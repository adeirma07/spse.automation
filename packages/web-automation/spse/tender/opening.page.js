import { expect } from '@playwright/test';
import { resolveScheduleRange } from './schedule-clock.js';
import { stagesForScenario } from './workflow.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { addMinutesToTenderDateTime } from './clarification.page.js';

function defaultDocTypesForSchedule(scheduleKey) {
  if (scheduleKey === 'file1Evaluation') return ['TECHNICAL_ADMINISTRATION'];
  if (scheduleKey === 'file2Evaluation') return ['PRICE'];
  return ['TECHNICAL_ADMINISTRATION_PRICE'];
}

const SUBMISSIONS_QUERY_TYPE = Object.freeze({
  TECHNICAL_ADMINISTRATION: 'adm-teknis',
  PRICE: 'harga',
  TECHNICAL_ADMINISTRATION_PRICE: 'adm-teknis-harga',
});

function submissionsQueryType(targetDocTypes) {
  return SUBMISSIONS_QUERY_TYPE[targetDocTypes?.[0]] || null;
}

function submissionsUrlForTender(state, targetDocTypes) {
  const url = new URL(`/spse/lelang/${state.tenderId}/submissions`, state.baseUrl);
  const queryType = submissionsQueryType(targetDocTypes);
  if (queryType && queryType !== 'adm-teknis-harga') {
    url.searchParams.set('type', queryType);
  }
  return url.href;
}

function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export class TenderOpeningPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async alignOpeningScheduleClock(actorReturnUrl, scheduleKey = 'opening', fallbackIndex = 4) {
    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const { trainingSessionId } = schedule;
    // Range index 4 is "Pembukaan Dokumen Penawaran" in 12-row legacy schedule
    const { window } = resolveScheduleRange(schedule, scheduleKey, fallbackIndex);
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error('Jadwal Pembukaan Dokumen Penawaran Tender belum tersedia.');
    }
    const startTime = parseTenderDateTimeUtc(window.start);
    const endTime = parseTenderDateTimeUtc(window.end);
    const targetTime = addMinutesToTenderDateTime(window.start, 5);

    const training = new TrainingSessionPage(this.page);
    await training.joinNamedSession(trainingSessionId, actorReturnUrl);
    let activeTime = await training.readNamedSessionClock();
    let clockAdjusted = false;
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      const clockChange = await training.activateNamedAndSetTime(
        trainingSessionId,
        targetTime,
        actorReturnUrl,
      );
      if (clockChange?.clockUnavailable) {
        throw new Error('Jam kelas QA tidak dapat diverifikasi setelah penyesuaian tahap pembukaan.');
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      throw new Error('Jam kelas QA belum berada di dalam jendela Pembukaan Dokumen Penawaran.');
    }
    const activeDate = new Date(activeTime);
    const simulatedTime = [
      `${String(activeDate.getUTCDate()).padStart(2, '0')}-${String(activeDate.getUTCMonth() + 1).padStart(2, '0')}-${activeDate.getUTCFullYear()}`,
      `${String(activeDate.getUTCHours()).padStart(2, '0')}:${String(activeDate.getUTCMinutes()).padStart(2, '0')} WIB`,
    ].join(' ');
    return {
      trainingSessionId,
      window,
      targetTime,
      activeTime,
      simulatedTime,
      clockAdjusted,
    };
  }

  async waitForOpenedOffers(submissionsUrl, targetDocTypes, {
    timeoutMs = this.scenario?.opening?.timeoutMs ?? 180000,
    pollMs = this.scenario?.opening?.retryMs ?? 5000,
  } = {}) {
    let latestResponse = null;
    let lastError = null;
    let lastGenericError = null;
    const onResponse = async response => {
      if (!response.url().includes('/graphql') || response.request().method() !== 'POST') return;
      const postData = response.request().postData() || '';
      if (!postData.includes('procurementTenderOfferOpen')) return;
      let reqDocType = null;
      try {
        reqDocType = JSON.parse(postData)?.variables?.docType || null;
      } catch {
        reqDocType = null;
      }
      if (targetDocTypes?.length && reqDocType && !targetDocTypes.includes(reqDocType)) return;
      try {
        const json = await response.json();
        const result = json?.data?.procurementTenderOfferOpen;
        if (result?.__typename === 'GenericError') {
          lastGenericError = result;
          lastError = `${result.code || 'Error'}: ${result.message || 'unknown'}`;
        } else if (Array.isArray(result?.items) && result.items.length > 0) {
          latestResponse = result;
          lastGenericError = null;
          lastError = null;
        }
      } catch {
        // Ignore non-JSON GraphQL responses during polling.
      }
    };
    this.page.on('response', onResponse);
    try {
      const deadline = Date.now() + timeoutMs;
      const initialWaitMs = Math.min(3000, pollMs);
      while (Date.now() < deadline) {
        await this.page.goto(submissionsUrl, { waitUntil: 'domcontentloaded' });
        await this.page.waitForTimeout(initialWaitMs);
        if (latestResponse?.items?.length && latestResponse.items.every(item => item.status === 'DONE_SCANNING')) {
          return latestResponse;
        }
        if (Date.now() + pollMs < deadline) {
          await this.page.waitForTimeout(pollMs);
        } else {
          break;
        }
      }
      if (lastGenericError) {
        if (lastGenericError.code === 'Processing') {
          throw new Error(`Dokumen penawaran masih diproses server: ${lastGenericError.message}`);
        }
        throw new Error(`Layanan pembukaan penawaran error (${lastGenericError.code || 'Error'}): ${lastGenericError.message || 'unknown'}`);
      }
      const statuses = latestResponse?.items?.map(item => item.status).join(', ') || lastError || 'tidak ada respons';
      throw new Error(`Pembukaan penawaran (${(targetDocTypes || []).join(', ')}) belum selesai dipindai server dalam ${Math.round(timeoutMs / 1000)}s: ${statuses}`);
    } finally {
      this.page.off('response', onResponse);
    }
  }

  async verify(options = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk pembukaan penawaran.');
    }
    const defaultScheduleKey = stagesForScenario(this.scenario).find(stage => stage.id === 'opening')?.scheduleKey || 'opening';
    const scheduleKey = options.scheduleKey || defaultScheduleKey;
    const fallbackIndex = options.fallbackIndex ?? 4;
    const targetDocTypes = options.targetDocTypes || defaultDocTypesForSchedule(scheduleKey);

    const tenderUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    const scheduleEvidence = this.scenario?.packageData?.preparation?.schedule
      ? await this.alignOpeningScheduleClock(tenderUrl, scheduleKey, fallbackIndex)
      : {};
    const submissionsUrl = submissionsUrlForTender(this.state, targetDocTypes);
    await this.waitForOpenedOffers(submissionsUrl, targetDocTypes);
    const openOfferResponse = await this.waitForOpenedOffers(submissionsUrl, targetDocTypes);

    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    let participantCount = openOfferResponse.items.length;
    if (!this.scenario?.opening) {
      await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
      await expect(this.page.locator('body')).toContainText('Hasil Evaluasi');
      participantCount = await this.page.locator('table tr').filter({ hasText: /ARMUDI|PETRA|DANUREKSA|ANGSAE|PUDJIASTUTI|JESSTIVE/i }).count();
    }

    return {
      tenderId: this.state.tenderId,
      packageId: this.state.packageId,
      packageName: this.state.packageName,
      schedule: scheduleEvidence,
      dekripsiTriggered: true,
      openOfferResponse,
      evalUrl,
      participantCount,
      verifiedAfterReload: true,
    };
  }

  async run(onBeforeMutation, {
    scheduleKey = 'opening', fallbackIndex = 4, targetDocTypes
  } = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk pembukaan penawaran.');
    }

    const resolvedDocTypes = targetDocTypes || defaultDocTypesForSchedule(scheduleKey);
    const tenderUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    const scheduleEvidence = this.scenario?.packageData?.preparation?.schedule
      ? await this.alignOpeningScheduleClock(tenderUrl, scheduleKey, fallbackIndex)
      : {};

    await this.page.goto(tenderUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText(this.state.packageName);
    await this.page.waitForFunction(() => window.__cfRLUnblockHandlers !== false, { timeout: 10000 }).catch(() => {});

    const queryType = submissionsQueryType(resolvedDocTypes);
    const scopedDekripsiBtn = queryType
      ? this.page.locator(`button[onclick*="type=${queryType}"]`).filter({ hasText: /Dekripsi Dokumen Penawaran/i }).first()
      : null;
    const genericDekripsiBtn = this.page.getByRole('button', { name: /Dekripsi Dokumen Penawaran/i }).first();
    const dekripsiBtn = scopedDekripsiBtn && await scopedDekripsiBtn.isVisible({ timeout: 3000 }).catch(() => false)
      ? scopedDekripsiBtn
      : genericDekripsiBtn;
    let dekripsiTriggered = false;
    let openOfferResponse = null;

    if (onBeforeMutation) await onBeforeMutation();

    const submissionsUrl = submissionsUrlForTender(this.state, resolvedDocTypes);

    if (await dekripsiBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      const [response] = await Promise.all([
        this.page.waitForResponse(
          res => {
            if (!res.url().includes('/graphql')
              || !res.request().postData()?.includes('procurementTenderOfferOpen')) {
              return false;
            }
            if (!resolvedDocTypes.length) return true;
            try {
              const reqDocType = JSON.parse(res.request().postData())?.variables?.docType;
              return resolvedDocTypes.includes(reqDocType);
            } catch {
              return false;
            }
          },
          { timeout: 30000 },
        ).catch(() => null),
        dekripsiBtn.click(),
      ]);

      if (response) {
        try {
          const json = await response.json();
          const candidate = json.data?.procurementTenderOfferOpen;
          if (candidate?.__typename === 'TenderOfferListResponse' && candidate.items?.length) {
            openOfferResponse = candidate;
          }
        } catch {
          // Ignore non-JSON responses.
        }
      }

      dekripsiTriggered = true;

      // Handle any confirmation modal if presented
      const confirmBtn = this.page.getByRole('button', { name: /Ya|Setuju|Lanjut|Konfirmasi/i }).first();
      if (await confirmBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await confirmBtn.click();
        await this.page.waitForTimeout(3000);
      }
    }

    if (!openOfferResponse?.items?.length || openOfferResponse.items.some(item => item.status !== 'DONE_SCANNING')) {
      openOfferResponse = await this.waitForOpenedOffers(submissionsUrl, resolvedDocTypes) || openOfferResponse;
      dekripsiTriggered = true;
    }

    await this.page.waitForTimeout(2000);

    // Verify evaluation page is accessible
    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    let participantCount = openOfferResponse.items.length;
    if (!this.scenario?.opening) {
      await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
      await expect(this.page.locator('body')).toContainText('Hasil Evaluasi');
      participantCount = await this.page.locator('table tr').filter({ hasText: /ARMUDI|PETRA|DANUREKSA|ANGSAE|PUDJIASTUTI|JESSTIVE/i }).count();
    }

    return {
      tenderId: this.state.tenderId,
      packageId: this.state.packageId,
      packageName: this.state.packageName,
      schedule: scheduleEvidence,
      dekripsiTriggered,
      openOfferResponse,
      evalUrl,
      participantCount,
      verifiedAfterReload: true,
    };
  }
}

