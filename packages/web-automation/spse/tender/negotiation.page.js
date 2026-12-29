import { expect } from '@playwright/test';
import { EvaluationPage } from '../pom/paket/evaluation.page.js';
import {
  assertExactUiMessage,
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../utils/mutation-evidence.js';
import { addMinutesToTenderDateTime, alignTenderScheduleClock } from './schedule-clock.js';
import { assertTenderStageCompletion } from './completion.js';
import { tenderMoney } from './finalization-evidence.js';

/**
 * Automates Pokja Seleksi clarification & technical/price negotiation:
 * 1. Sends negotiation invitation to the ranked winner.
 * 2. Records negotiated price in Handsontable (`negosiasi_rincian`) and saves.
 * 3. Verifies persisted negotiated price both on `negosiasi_rincian` and on `/evaluasi/<tenderId>`.
 */
export class TenderNegotiationPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  targetNegotiatedPrice(winner) {
    const configured = Number(this.scenario.negotiation?.price);
    if (Number.isSafeInteger(configured) && configured > 0) {
      return configured;
    }
    const basePrice = Math.round(Number(winner.winnerPrice));
    if (!Number.isSafeInteger(basePrice) || basePrice <= 0) {
      throw new Error('Harga penawaran pemenang belum valid untuk negosiasi.');
    }
    if (basePrice > 50000) return basePrice - 50000;
    return Math.max(1000, Math.round(basePrice * 0.95));
  }

  async sendInvitation(evaluation, winner, schedule) {
    const inviteUrl = new URL(
      `/spse/evaluasi/${winner.winnerId}/kirim_undangan_negosiasi`,
      this.state.baseUrl,
    ).href;
    await this.page.goto(inviteUrl, { waitUntil: 'domcontentloaded' });
    const form = this.page.locator('form[action*="submit_kirim_und_negosiasi"]').first();
    await form.waitFor({
      state: 'visible',
      timeout: 30000
    });

    const inviteStart = addMinutesToTenderDateTime(schedule.window.start, 30);
    const inviteEnd = schedule.window.end;
    const place = this.scenario.negotiation?.place || 'Ruang Klarifikasi & Negosiasi QA - Kota Cirebon';
    const mechanism = this.scenario.negotiation?.mechanism || 'false';

    await evaluation.setDateTimeInput(
      form.locator('input[name="waktu"]'),
      inviteStart,
      'Waktu mulai undangan negosiasi',
    );
    await evaluation.setDateTimeInput(
      form.locator('input[name="sampai"]'),
      inviteEnd,
      'Waktu selesai undangan negosiasi',
    );
    await form.locator('textarea[name="tempat"]').fill(place);
    await form.locator('select[name="is_online"]').selectOption(mechanism);

    const submitButton = form.locator('button#simpan[type="submit"]').first();
    const [response] = await Promise.all([
      this.page.waitForResponse(
        candidate => candidate.request().method() === 'POST'
          && candidate.url().includes(`/evaluasi/${winner.winnerId}/submit_kirim_und_negosiasi`),
        { timeout: 30000 },
      ),
      submitButton.click(),
    ]);
    assertSuccessfulMutationResponse(response, 'Pengiriman undangan negosiasi Seleksi');
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);

    return {
      inviteUrl,
      start: inviteStart,
      end: inviteEnd,
      place,
      mechanism,
      response: buildHttpMutationEvidence(response),
      sent: true,
    };
  }

  async saveNegotiatedPrice(evaluation, winner, targetPrice) {
    const negoUrl = new URL(
      `/spse/evaluasi/${winner.winnerId}/negosiasi_rincian`,
      this.state.baseUrl,
    ).href;
    await this.page.goto(negoUrl, { waitUntil: 'domcontentloaded' });
    await this.page.getByText('TOTAL HARGA NEGOSIASI', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });

    const winnerCheckbox = this.page.locator('#pemenang');
    await winnerCheckbox.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (!await winnerCheckbox.isChecked()) {
      await winnerCheckbox.check();
    }

    const editResult = await evaluation.setNegotiatedItemPrice(targetPrice);
    const saveButton = this.page.locator('#simpan');
    await expect(saveButton).toBeEnabled({ timeout: 10000 });

    const [response] = await Promise.all([
      this.page.waitForResponse(
        candidate => candidate.request().method() === 'POST'
          && candidate.url().includes(`/evaluasi/${winner.winnerId}/submitnegosiasirincian`),
        { timeout: 30000 },
      ),
      saveButton.click(),
    ]);
    assertSuccessfulMutationResponse(response, 'Penyimpanan hasil negosiasi Seleksi');
    const json = await response.json().catch(() => null);
    if (json && json.result !== 'ok') {
      throw new Error(`Penyimpanan negosiasi ditolak server: ${json.result}`);
    }

    await this.page.getByText('Data berhasil tersimpan', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    assertExactUiMessage(bodyText, 'Data berhasil tersimpan', 'Penyimpanan hasil negosiasi Seleksi');

    // Reload negosiasi_rincian and verify persistence
    await this.page.goto(negoUrl, { waitUntil: 'domcontentloaded' });
    await this.page.getByText('TOTAL HARGA NEGOSIASI', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const tableCell = this.page.locator('#tbl-rincian table.htCore tbody tr:has(td)').first().locator('td').nth(4);
    const persistedCellText = normalizeUiText(await tableCell.innerText());
    const expectedPriceText = targetPrice.toLocaleString('id-ID');
    if (!persistedCellText.includes(expectedPriceText)) {
      throw new Error(`Harga negosiasi belum persisten setelah reload: diharapkan ${expectedPriceText}, ditemukan ${persistedCellText}`);
    }
    const persistedTotalText = normalizeUiText(await this.page.locator('#rekap #total_hps').innerText());
    const persistedTotal = tenderMoney(persistedTotalText);
    if (Math.abs(persistedTotal - evaluation.expectedNegotiatedTotal) > 0.01) {
      throw new Error(`Total negosiasi setelah reload (${persistedTotal}) tidak cocok dengan ${evaluation.expectedNegotiatedTotal}.`);
    }
    if (!await this.page.locator('#pemenang').isChecked()) {
      throw new Error('Status checkbox Pemenang pada negosiasi_rincian tidak persisten.');
    }

    return {
      negoUrl,
      editResult,
      persistedCellText,
      persistedTotalText,
      persistedTotal,
      response: buildHttpMutationEvidence(response),
    };
  }

  async run(onBeforeMutation = async () => {}, { scheduleKey = 'negotiation', fallbackIndex = 18 } = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk tahap negosiasi.');
    }
    const winner = this.state.evidence?.winner;
    assertTenderStageCompletion('winner', winner, this.state);

    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const schedule = await alignTenderScheduleClock(
      this.page,
      this.scenario.packageData?.preparation?.schedule,
      {
        scheduleKey,
        fallbackIndex,
        boundary: 'start',
        offsetMinutes: 15,
        upperBoundEnd: true,
        returnUrl: evalUrl,
        missingMessage: 'Jadwal Klarifikasi dan Negosiasi Teknis dan Biaya belum tersedia.',
        unavailableMessage: 'Jam kelas QA tidak dapat diverifikasi setelah penyesuaian jadwal negosiasi.',
        notReachedMessage: 'Jam kelas QA belum berada di dalam jendela Klarifikasi dan Negosiasi.',
      },
    );

    const evaluation = new EvaluationPage(this.page);
    evaluation.evaluationUrl = evalUrl;
    const targetPrice = this.targetNegotiatedPrice(winner);

    await onBeforeMutation();
    const invitation = await this.sendInvitation(evaluation, winner, schedule);
    const saved = await this.saveNegotiatedPrice(evaluation, winner, targetPrice);

    // Verify Harga Negosiasi is reflected on the evaluation overview table
    await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText('Hasil Evaluasi');
    const winnerRow = this.page.locator('table tr').filter({ hasText: winner.winnerName }).first();
    await expect(winnerRow).toContainText(targetPrice.toLocaleString('id-ID'));
    const winnerRowText = normalizeUiText(await winnerRow.innerText());

    return {
      tenderId: this.state.tenderId,
      packageId: this.state.packageId,
      packageName: this.state.packageName,
      winnerId: winner.winnerId,
      winnerName: winner.winnerName,
      originalPrice: winner.winnerPrice,
      negotiatedPrice: saved.persistedTotal,
      negotiatedTotalText: saved.persistedTotalText,
      schedule,
      invitation,
      saved,
      evaluationUrl: evalUrl,
      winnerRowText,
      persisted: true,
      verifiedAfterReload: true,
    };
  }
}
