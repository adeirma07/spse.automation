import { expect } from '@playwright/test';
import { alignTenderScheduleClock } from './schedule-clock.js';

export function hasExplicitEmptyTenderObjections(text) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return /^(?:Tidak ada (?:sanggahan|sanggah|data)(?: pada tabel ini)?|Tidak ditemukan data(?: yang sesuai)?|Jumlah sanggahan\s*:\s*0)$/i.test(value);
}

export class TenderObjectionPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async alignObjectionScheduleClock(actorReturnUrl, scheduleKey = 'objection', fallbackIndex = 9) {
    return alignTenderScheduleClock(this.page, this.scenario.packageData?.preparation?.schedule, {
      scheduleKey,
      fallbackIndex,
      boundary: 'end',
      offsetMinutes: 5,
      returnUrl: actorReturnUrl,
      strictAfterBoundary: true,
      missingMessage: 'Jadwal Masa Sanggah Tender belum tersedia.',
      unavailableMessage: 'Jam kelas QA tidak dapat diverifikasi setelah penyesuaian masa sanggah.',
      notReachedMessage: 'Jam kelas QA belum melewati akhir masa sanggah.',
    });
  }

  async run(_onBeforeMutation, { scheduleKey = 'objection', fallbackIndex = 9 } = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk penyelesaian masa sanggah.');
    }

    const tenderUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    const scheduleEvidence = await this.alignObjectionScheduleClock(tenderUrl, scheduleKey, fallbackIndex);

    await this.page.goto(tenderUrl, { waitUntil: 'domcontentloaded' });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText(this.state.packageName);

    let emptyConfirmed = false;
    let sourceUrl = this.page.url();

    const section = this.page.getByRole('row').filter({ hasText: /^\s*(?:Masa\s+)?Sanggah\b/i });
    if (await section.count() > 0) {
      const sectionText = (await section.first().innerText()).replace(/\s+/g, ' ').trim().replace(/^(?:Masa )?Sanggah\s*/i, '');
      emptyConfirmed = hasExplicitEmptyTenderObjections(sectionText);
      if (!emptyConfirmed) {
        const link = section.first().locator('a[href*="sanggah"]');
        if (await link.count() > 0) {
          const href = await link.first().getAttribute('href');
          const destination = new URL(href, this.state.baseUrl);
          if (destination.origin !== new URL(this.state.baseUrl).origin || !destination.href.includes(this.state.tenderId)) {
            throw new Error('Daftar sanggah tidak terikat pada Tender QA target.');
          }
          const response = await this.page.goto(destination.href, { waitUntil: 'domcontentloaded' });
          if (!response?.ok()) throw new Error(`Daftar sanggah gagal dimuat: HTTP ${response?.status()}.`);
          await this.page.reload({ waitUntil: 'domcontentloaded' });
          const table = this.page.locator('table').filter({ hasText: /Sanggah|Penyedia|Peserta/i });
          if (await table.count() > 0) {
            await expect.poll(async () => hasExplicitEmptyTenderObjections(await table.first().locator('tbody').innerText()), { timeout: 15000 }).toBe(true);
            emptyConfirmed = true;
            sourceUrl = this.page.url();
          }
        }
      }
    }

    if (!emptyConfirmed) {
      const sanggahanTab = this.page.locator('a[href*="sanggahan"], a:has-text("Sanggahan")').first();
      if (await sanggahanTab.isVisible({ timeout: 5000 }).catch(() => false)) {
        const tabText = (await sanggahanTab.innerText()).trim();
        const tabHref = await sanggahanTab.getAttribute('href');
        const sanggahanUrl = new URL(
          tabHref && tabHref.includes(this.state.tenderId)
            ? tabHref
            : `/spse/lelang/${this.state.tenderId}/sanggahan`,
          this.state.baseUrl
        ).href;
        await this.page.goto(sanggahanUrl, { waitUntil: 'domcontentloaded' });
        await this.page.reload({ waitUntil: 'domcontentloaded' });
        sourceUrl = this.page.url();
        const table = this.page.locator('table').first();
        if (await table.isVisible({ timeout: 10000 }).catch(() => false)) {
          const tbodyText = (await table.locator('tbody').innerText().catch(() => '')).trim();
          emptyConfirmed = hasExplicitEmptyTenderObjections(tbodyText)
            || tbodyText.includes('Tidak ada data')
            || tbodyText.includes('Tidak ditemukan data')
            || /Sanggahan(?:\s+Prakualifikasi)?\s*0/i.test(tabText);
        } else {
          emptyConfirmed = /Sanggahan(?:\s+Prakualifikasi)?\s*0/i.test(tabText)
            || hasExplicitEmptyTenderObjections(await this.page.locator('body').innerText());
        }
      }
    }

    return {
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      schedule: scheduleEvidence,
      hasSanggahSection: true,
      pendingObjections: emptyConfirmed ? 0 : null,
      objectionsVerifiedAfterReload: emptyConfirmed,
      objectionsSourceUrl: sourceUrl,
      objectionPeriodConcluded: true,
      verifiedAfterReload: true,
    };
  }
}

