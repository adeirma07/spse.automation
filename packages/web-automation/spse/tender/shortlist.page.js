import { expect } from '@playwright/test';
import { alignTenderScheduleClock } from './schedule-clock.js';

export class TenderShortlistPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async run(onBeforeMutation = async () => {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Identitas Tender belum tersedia untuk Penetapan & Pengumuman Hasil Prakualifikasi.');
    }

    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const detailUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;

    const scheduleDecision = await alignTenderScheduleClock(this.page, schedule, {
      scheduleKey: 'shortlistDecision',
      fallbackIndex: 6,
      offsetMinutes: 30,
      upperBoundEnd: true,
      returnUrl: evalUrl,
      missingMessage: 'Jadwal Penetapan Hasil Prakualifikasi belum tersedia.',
      unavailableMessage: 'Jam kelas QA tidak dapat diverifikasi untuk Penetapan Hasil Prakualifikasi.',
      notReachedMessage: 'Jam kelas QA belum berada di jendela Penetapan Hasil Prakualifikasi.',
    });

    await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText(this.state.packageName);

    let decisionSubmittedThisRun = false;
    const penetrateLink = this.page.locator('a[href*="/penetapanpra"]').first();
    if (await penetrateLink.isVisible({ timeout: 3000 }).catch(() => false)) {
      await penetrateLink.click();
      const saveBtn = this.page.locator(
        '#formPenetapan #btnSimpan, form[action*="submit_penetapanpra"] button[type="submit"]'
      ).first();
      await expect(saveBtn).toBeVisible({ timeout: 15000 });
      await onBeforeMutation();
      const [submitResp] = await Promise.all([
        this.page.waitForResponse(
          res => res.url().includes('submit_penetapanpra') && res.request().method() === 'POST',
          { timeout: 30000 }
        ),
        saveBtn.click(),
      ]);
      if (!submitResp.ok() && submitResp.status() !== 302) {
        throw new Error(`Penetapan Pemenang Prakualifikasi gagal: HTTP ${submitResp.status()}.`);
      }
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      decisionSubmittedThisRun = true;
    }

    await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
    const evalBodyAfter = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    const decisionConfirmed = /Penetapan Pemenang Prakualifikasi sudah dilakukan/i.test(evalBodyAfter);
    if (!decisionConfirmed) {
      throw new Error('Status Penetapan Pemenang Prakualifikasi sudah dilakukan belum terverifikasi setelah reload.');
    }

    const scheduleAnnouncement = await alignTenderScheduleClock(this.page, schedule, {
      scheduleKey: 'shortlistAnnouncement',
      fallbackIndex: 7,
      offsetMinutes: 30,
      upperBoundEnd: true,
      returnUrl: detailUrl,
      missingMessage: 'Jadwal Pengumuman Hasil Prakualifikasi belum tersedia.',
      unavailableMessage: 'Jam kelas QA tidak dapat diverifikasi untuk Pengumuman Hasil Prakualifikasi.',
      notReachedMessage: 'Jam kelas QA belum berada di jendela Pengumuman Hasil Prakualifikasi.',
    });

    await this.page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText(this.state.packageName);

    let announcementSentThisRun = false;
    const detailTextBefore = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    const undanganLink = this.page.locator('a[href*="/undanganprakualifikasi"], a[href*="/undanganpra"]').first();
    const linkVisible = await undanganLink.waitFor({
      state: 'visible',
      timeout: 8000
    }).then(() => true).catch(() => false);
    if (!/Pengumuman Pemenang Prakualifikasi sudah terkirim|Sudah dikirim/i.test(detailTextBefore) && linkVisible) {
      await undanganLink.click();
      await this.page.waitForLoadState('domcontentloaded');

      const legacySendBtn = this.page.locator(
        'form[action*="kirimundanganprakualifikasi"] #simpan, form[action*="kirimundanganprakualifikasi"] button[type="submit"]'
      ).first();
      const reactSendBtn = this.page.getByRole('button', { name: /^(Kirim|Kirim Pengumuman|Kirim Undangan|Simpan)$/i }).first();
      await Promise.race([
        legacySendBtn.waitFor({
          state: 'visible',
          timeout: 15000
        }).catch(() => null),
        reactSendBtn.waitFor({
          state: 'visible',
          timeout: 15000
        }).catch(() => null),
      ]);
      await onBeforeMutation();
      if (await legacySendBtn.isVisible().catch(() => false)) {
        const [sendResp] = await Promise.all([
          this.page.waitForResponse(
            res => res.url().includes('kirimundanganprakualifikasi') && res.request().method() === 'POST',
            { timeout: 30000 }
          ),
          legacySendBtn.click(),
        ]);
        if (!sendResp.ok() && sendResp.status() !== 302) {
          throw new Error(`Pengiriman Pengumuman Hasil Prakualifikasi gagal: HTTP ${sendResp.status()}.`);
        }
      } else {
        await expect(reactSendBtn).toBeVisible({ timeout: 15000 });
        await reactSendBtn.click();
        const confirmBtn = this.page.getByRole('dialog').getByRole('button', { name: /^(Ya|Kirim|Ya, Kirim|Konfirmasi)$/i }).first();
        if (await confirmBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
          await confirmBtn.click();
        }
      }
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      await this.page.waitForTimeout(2000);
      announcementSentThisRun = true;
    }

    await this.page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    await this.page.getByText(/Pengumuman Pemenang Prakualifikasi sudah terkirim|Sudah dikirim|Sanggahan Prakualifikasi|Pengumuman Hasil Prakualifikasi/i).first().waitFor({
      state: 'visible',
      timeout: 20000
    }).catch(() => null);
    const detailTextAfter = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    const announcementSent = /Pengumuman Pemenang Prakualifikasi sudah terkirim|Sudah dikirim|Sanggahan Prakualifikasi|Pengumuman Hasil Prakualifikasi/i.test(detailTextAfter);
    if (!announcementSent) {
      throw new Error('Status Pengumuman Pemenang Prakualifikasi sudah terkirim belum terverifikasi setelah reload.');
    }

    return {
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      decisionConfirmed,
      decisionSubmittedThisRun,
      announcementSent,
      announcementSentThisRun,
      verifiedAfterReload: true,
      scheduleDecision,
      scheduleAnnouncement,
    };
  }
}
