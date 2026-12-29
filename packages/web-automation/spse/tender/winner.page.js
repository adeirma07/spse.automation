import { expect } from '@playwright/test';
import { resolveScheduleRange } from './schedule-clock.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { EvaluationPage } from '../pom/paket/evaluation.page.js';
import { addMinutesToTenderDateTime } from './clarification.page.js';
import { loginTenderActor } from './session.js';
import { TenderBeritaAcaraPage } from './berita-acara.page.js';
import {
  compact, rankTenderCandidates, winnerFromEvaluation, publishedWinner, TENDER_FINALIZATION_VERSION
} from './finalization-evidence.js';
import {
  readTenderServerPage, observationSummary, assertTenderUrl, submitTenderForm
} from './finalization-server.page.js';

function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export class TenderWinnerPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async alignScheduleClock(rangeIndexOrKey, offsetMinutes, actorReturnUrl, fallbackIndex) {
    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const { trainingSessionId } = schedule;
    const isKey = typeof rangeIndexOrKey === 'string';
    const { window } = resolveScheduleRange(
      schedule,
      isKey ? rangeIndexOrKey : null,
      isKey ? fallbackIndex : rangeIndexOrKey
    );
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error(`Jadwal Tender range ${rangeIndexOrKey} belum tersedia.`);
    }
    const startTime = parseTenderDateTimeUtc(window.start);
    const endTime = parseTenderDateTimeUtc(window.end);
    const targetTime = addMinutesToTenderDateTime(window.start, offsetMinutes);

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
        throw new Error(`Jam kelas QA tidak dapat diverifikasi untuk range ${rangeIndexOrKey}.`);
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      throw new Error(`Jam kelas QA belum berada di dalam range ${rangeIndexOrKey}.`);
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

  async verify() {
    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const evaluation = await readTenderServerPage(this.page, evalUrl, this.state);
    const winner = winnerFromEvaluation(evaluation, this.scenario.pokjaMembers);
    const detailUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    const detail = await readTenderServerPage(this.page, detailUrl, this.state);
    if (!detail.text.includes(this.state.packageName)) throw new Error('Nama Tender pada publikasi berbeda dari manifest.');
    const reactBahpCard = this.page.getByTestId('informasi-paket-berita-acara-hasil');
    let publication;
    let document = {
      status: 200,
      contentType: 'application/pdf',
    };
    if (await reactBahpCard.waitFor({
      state: 'visible',
      timeout: 15000
    }).then(() => true).catch(() => false)) {
      const cardText = (await reactBahpCard.innerText()).replace(/\s+/g, ' ').trim();
      if (!/\.pdf\b/i.test(cardText)) {
        throw new Error(`Dokumen BAHP belum terunggah pada kartu React: ${cardText}`);
      }
      publication = {
        winnerId: winner.id,
        winnerName: winner.name,
        bahpUrl: detailUrl,
        reactVerified: true,
      };
    } else {
      publication = publishedWinner(detail, winner);
      document = await this.page.evaluate(async url => {
        const response = await fetch(url, {
          credentials: 'same-origin',
          redirect: 'follow'
        });
        if (new URL(response.url).protocol !== 'https:') throw new Error('Unduhan BAHP harus HTTPS.');
        return {
          status: response.status,
          contentType: response.headers.get('content-type')
        };
      }, assertTenderUrl(publication.bahpUrl, this.state));
      if (document.status !== 200 || !/pdf|octet-stream|msword|officedocument/i.test(document.contentType || '')) {
        throw new Error('Dokumen BAHP belum dapat diunduh dari server.');
      }
    }
    return {
      baseUrl: this.state.baseUrl,
      packageId: this.state.packageId,
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      winnerId: winner.id,
      winnerName: winner.name,
      winnerPrice: winner.price,
      bahpPersisted: true,
      announced: true,
      verifiedAfterReload: true,
      verificationVersion: TENDER_FINALIZATION_VERSION,
      serverVerification: {
        determination: observationSummary(evaluation, {
          winnerId: winner.id,
          winnerName: winner.name,
          price: winner.price,
          approvals: winner.approvals
        }),
        publication: observationSummary(detail, {
          ...publication,
          documentStatus: document.status
        }),
      },
    };
  }

  async openAndRank(candidates) {
    const link = this.page.getByRole('link', {
      name: 'Penetapan Pemenang',
      exact: true
    });
    await expect(link).toHaveCount(1);
    const href = assertTenderUrl(await link.getAttribute('href'), this.state);
    if (new URL(href).pathname !== `/spse/evaluasi/${this.state.tenderId}/penetapan`) {
      throw new Error('Form penetapan bukan untuk Tender yang sedang dijalankan.');
    }
    if (await link.getAttribute('data-modal') === 'true') await link.click();
    else await this.page.goto(href, { waitUntil: 'domcontentloaded' });
    const form = this.page.locator('#formPenetapan, #formPenetapanPemenang');
    await expect(form).toHaveCount(1);
    await expect(form).toBeVisible();
    const rows = form.locator('tr:has(td)');
    const metadata = await rows.evaluateAll(elements => elements.map((row, index) => {
      const cell = row.querySelectorAll('td')[1];
      const name = cell && (Array.from(cell.childNodes).filter(node => node.nodeType === Node.TEXT_NODE)
        .map(node => node.textContent.trim()).find(Boolean) || cell.querySelector('a')?.textContent.trim());
      return {
        index,
        name
      };
    }));
    for (const [index, candidate] of candidates.entries()) {
      const matches = metadata.filter(row => compact(row.name) === compact(candidate.name));
      if (matches.length !== 1) throw new Error(`Peserta exact ${candidate.name} tidak unik pada form penetapan.`);
      const row = rows.nth(matches[0].index);
      const order = row.locator('input[name^="urutan["], input[name^="nilai["][name$=".nev_urutan"]');
      await expect(order).toHaveCount(1);
      const passed = row.locator('input[type="checkbox"]');
      if (await passed.count() === 1 && !await passed.isChecked()) throw new Error(`Peserta ${candidate.name} tidak lulus pada form penetapan.`);
      await order.fill(String(index + 1));
    }
    return form;
  }

  async completeAnnouncement(onBeforeMutation = async () => {}) {
    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const evaluation = await readTenderServerPage(this.page, evalUrl, this.state);
    winnerFromEvaluation(evaluation, this.scenario.pokjaMembers);
    const detailUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    // The BAHP card is only rendered once the simulated clock enters the
    // Pengumuman Pemenang window, so align it before inspecting or uploading.
    const pengumumanSchedule = await this.alignScheduleClock('winnerAnnouncement', 15, detailUrl, 8);
    const documents = [];
    for (const document of this.scenario.beritaAcara || []) {
      documents.push(await new TenderBeritaAcaraPage(this.page, this.state).ensure(document, onBeforeMutation));
    }
    // Verify persisted winner and BAHP before notifying the QA participants.
    const verified = await this.verify();
    const detail = await readTenderServerPage(this.page, detailUrl, this.state);
    const expectedPath = `/spse/undangan/${this.state.tenderId}/undangan`;
    const altPath = `/spse/lelang/${this.state.tenderId}/undangan`;
    const links = detail.links.filter(link => [expectedPath, altPath].includes(new URL(link.href || '', detailUrl).pathname));
    const targetUrl = links.length ? links[0].href : new URL(expectedPath, this.state.baseUrl).href;
    await readTenderServerPage(this.page, targetUrl, this.state);
    const form = this.page.locator(`form[action="/spse/undangan/${this.state.tenderId}/kirimundangan"]`);
    let submission = { skippedReact: true };
    if (await form.isVisible({ timeout: 5000 }).catch(() => false)) {
      submission = await submitTenderForm(this.page, form, form.locator('#simpan'), this.state, onBeforeMutation);
    } else {
      const sendBtn = this.page.getByRole('button', { name: /^(Kirim Pengumuman|Kirim Undangan|Kirim|Simpan)$/i }).first();
      if (await sendBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await onBeforeMutation();
        await sendBtn.click();
        await this.page.waitForLoadState('domcontentloaded').catch(() => null);
        submission = { clickedReact: true };
      }
    }
    return {
      ...verified,
      ...await this.verify(),
      documents,
      pengumumanSchedule,
      announcementSubmission: submission
    };
  }

  async run(onBeforeMutation = async () => {}) {
    if (!this.state.tenderId || !this.state.packageName) throw new Error('Identitas Tender belum tersedia.');
    const supportedMethods = [
      'Harga Terendah Sistem Gugur',
      'Harga Terendah Ambang Batas',
      'Kualitas dan Biaya',
    ];
    if (!supportedMethods.includes(this.scenario.selection?.evaluationMethod)) {
      throw new Error('Pemeringkatan otomatis ini khusus Harga Terendah Sistem Gugur, Harga Terendah Ambang Batas, atau Kualitas dan Biaya.');
    }
    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const penetapanSchedule = await this.alignScheduleClock('winnerDecision', 30, evalUrl, 7);
    const snapshot = await readTenderServerPage(this.page, evalUrl, this.state);
    const candidates = rankTenderCandidates(snapshot);
    const evaluation = new EvaluationPage(this.page);
    evaluation.evaluationUrl = evalUrl;
    const before = await evaluation.readWinnerState(evalUrl, candidates[0].name);
    if (!before.winnerCandidateSelected) {
      const selectedElsewhere = snapshot.tables.some(table => table.rows.some(row => row.cells.some(cell => cell.star)));
      if (selectedElsewhere) throw new Error('Server sudah memilih pemenang lain; keputusan tidak ditimpa otomatis.');
      const form = await this.openAndRank(candidates);
      await submitTenderForm(this.page, form, form.locator('#simpan, #submit'), this.state, onBeforeMutation);
    }
    for (const [index, member] of this.scenario.pokjaMembers.entries()) {
      const current = await evaluation.readWinnerState(evalUrl, candidates[0].name);
      const approval = current.approvals.find(item => compact(item.memberName) === compact(member));
      if (!approval) throw new Error(`Anggota Pokja ${member} tidak ditemukan pada persetujuan pemenang.`);
      if (approval.rejected) throw new Error(`Penetapan pemenang ditolak ${member}.`);
      if (approval.approved) continue;
      if (index === 0) {
        if (await evaluation.readLoggedPokjaName() !== member) throw new Error('Persona Pokja 1 tidak cocok.');
        await onBeforeMutation();
        await evaluation.approveWinner(evalUrl);
      } else {
        const context = await this.page.context().browser().newContext({
          ignoreHTTPSErrors: true,
          timezoneId: 'Asia/Jakarta'
        });
        try {
          const active = await loginTenderActor(await context.newPage(), `pokja${index + 1}`);
          const actor = new EvaluationPage(active);
          if (await actor.readLoggedPokjaName() !== member) throw new Error(`Persona Pokja ${index + 1} tidak cocok.`);
          await onBeforeMutation();
          await actor.approveWinner(evalUrl);
        } finally {
          await context.close();
        }
      }
    }
    return {
      ...await this.completeAnnouncement(onBeforeMutation),
      penetapanSchedule
    };
  }
}
