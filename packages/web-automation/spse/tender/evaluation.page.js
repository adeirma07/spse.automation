import { expect } from '@playwright/test';
import { resolveScheduleRange } from './schedule-clock.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { addMinutesToTenderDateTime } from './clarification.page.js';
import { EvaluationPage } from '../pom/paket/evaluation.page.js';

export function submittedTenderParticipants(rows, providers = []) {
  const names = providers.map(provider => provider.displayName?.trim().toLowerCase()).filter(Boolean);
  const excluded = rows.filter(row => /Tidak Ada Penawaran/i.test(row.text || '')
    || (names.length > 0 && !names.includes(row.participantName?.trim().toLowerCase()) && !/Rp/i.test(row.text || '')));
  const submitted = rows.filter(row => !excluded.includes(row));
  if (names.length && (submitted.length !== names.length
    || submitted.some(row => !names.includes(row.participantName.trim().toLowerCase())))) {
    throw new Error('Peserta dengan penawaran tidak cocok dengan identitas penyedia QA yang dikonfigurasi.');
  }
  return {
    submitted,
    excluded
  };
}

function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export class TenderEvaluationPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async alignEvaluationScheduleClock(actorReturnUrl, scheduleKeyOrOptions = 'evaluation', fallbackIndexArg = 5) {
    const scheduleKey = typeof scheduleKeyOrOptions === 'string' ? scheduleKeyOrOptions : (scheduleKeyOrOptions?.scheduleKey || 'evaluation');
    const fallbackIndex = typeof scheduleKeyOrOptions === 'object' && scheduleKeyOrOptions !== null
      ? (scheduleKeyOrOptions.fallbackIndex ?? fallbackIndexArg)
      : fallbackIndexArg;
    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const { trainingSessionId } = schedule;
    // Range index 5 is "Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga" in 12-row schedule
    const { window } = resolveScheduleRange(schedule, scheduleKey, fallbackIndex);
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error('Jadwal Evaluasi Penawaran Tender belum tersedia.');
    }
    const startTime = parseTenderDateTimeUtc(window.start);
    const endTime = parseTenderDateTimeUtc(window.end);
    const targetTime = addMinutesToTenderDateTime(window.start, 30);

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
        throw new Error('Jam kelas QA tidak dapat diverifikasi setelah penyesuaian tahap evaluasi.');
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      throw new Error('Jam kelas QA belum berada di dalam jendela Evaluasi Penawaran.');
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

  async run(onBeforeMutation, {
    scheduleKey = 'evaluation', fallbackIndex = 5, sectionKeys = null
  } = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk evaluasi penawaran.');
    }

    this.page.on('dialog', dialog => dialog.accept().catch(() => null));

    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const scheduleEvidence = await this.alignEvaluationScheduleClock(evalUrl, {
      scheduleKey,
      fallbackIndex
    });

    await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText('Hasil Evaluasi');

    // Read participants from the evaluation table
    const participantRows = await this.page.locator('table tr').evaluateAll(rows => rows.map(r => {
      const text = r.innerText.replace(/\s+/g, ' ').trim();
      const cells = Array.from(r.querySelectorAll('td')).map(c => c.textContent?.trim());
      const link = r.querySelector('a[href*="/detail"]');
      return {
        text,
        cells,
        participantName: link ? link.textContent?.trim() : null,
        detailHref: link ? link.getAttribute('href') : null,
      };
    })).then(rows => rows.filter(r => r.participantName));
    const { submitted: tableRows, excluded: excludedParticipants } = submittedTenderParticipants(participantRows, this.scenario.providerAccounts);

    if (!tableRows.length) {
      throw new Error('Tabel Hasil Evaluasi tidak memuat baris peserta.');
    }

    const results = [];
    const evaluation = new EvaluationPage(this.page);
    evaluation.evaluationUrl = evalUrl;
    for (const participant of tableRows) {
      const detailUrl = new URL(participant.detailHref, evalUrl);
      if (detailUrl.origin !== new URL(this.state.baseUrl).origin || !detailUrl.pathname.startsWith('/spse/evaluasi/')) {
        throw new Error('Detail peserta bukan rute evaluasi Tender QA.');
      }
      await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
      if (onBeforeMutation) await onBeforeMutation();
      const result = await evaluation.evaluateAllRequirementsAsPassed(participant.participantName, { sectionKeys });
      results.push({
        ...result,
        persisted: result.completed === true && result.sections.every(section => section.persisted === true)
      });
    }
    await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });

    let technicalAnnouncement = null;
    if (scheduleKey === 'file1Evaluation' && this.scenario.packageData?.preparation?.schedule?.scheduleMap?.file1Announcement != null) {
      const announcementSchedule = await this.alignEvaluationScheduleClock(evalUrl, {
        scheduleKey: 'file1Announcement',
        fallbackIndex: 14,
      });
      await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
      const alreadyAnnounced = await this.page.getByText(/Penetapan Pemenang Teknis sudah dilakukan/i).isVisible({ timeout: 2000 }).catch(() => false);
      if (!alreadyAnnounced) {
        const announceLink = this.page.locator(`a[href*="/evaluasi/${this.state.tenderId}/penetapanteknis"]`).first();
        if (await announceLink.isVisible({ timeout: 5000 }).catch(() => false)) {
          await announceLink.click();
          await this.page.locator('#simpan').waitFor({
            state: 'visible',
            timeout: 15000
          });
          if (onBeforeMutation) await onBeforeMutation();
          await Promise.all([
            this.page.waitForURL(new RegExp(`/spse/evaluasi/${this.state.tenderId}(?:$|\\?)`), { timeout: 30000 }).catch(() => null),
            this.page.locator('#simpan').click(),
          ]);
          await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
        }
      }
      await expect(this.page.locator('body')).toContainText(/Penetapan Pemenang Teknis sudah dilakukan/i);
      technicalAnnouncement = {
        schedule: announcementSchedule,
        announced: true,
      };
    }

    return {
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      sectionKeys: sectionKeys?.length ? [...sectionKeys] : null,
      schedule: scheduleEvidence,
      ...(technicalAnnouncement ? { technicalAnnouncement } : {}),
      evaluationUrl: evalUrl,
      participants: tableRows.map(r => ({
        name: r.participantName,
        detailHref: r.detailHref,
      })),
      results,
      excludedParticipants,
      verifiedAfterReload: true,
    };
  }
}

