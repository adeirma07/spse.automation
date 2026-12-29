import path from 'node:path';
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { FormTenderPage } from '../pom/paket/form-tender.page.js';

export class TenderAssignmentPage {
  constructor(page, state, scenario) {
    Object.assign(this, {
      page,
      state,
      scenario
    });
  }

  async open() {
    const {
      page, state, scenario
    } = this;
    const response = await page.goto(new URL(`/spse/paket/${state.packageId}/edit`, state.baseUrl).href);
    if (!response?.ok()) throw new Error(`Halaman paket KUPPBJ HTTP ${response?.status()}`);
    await expect(page.locator('a[href*="access-management"]')).toContainText(scenario.kuppbjName);
    await expect(page.locator('body')).toContainText(state.packageName);
    await expect(page.locator('body')).toContainText(state.rupId);
    await page.getByRole('button', { name: /Selanjutnya/ }).click();
    await expect(page).toHaveURL(/step=2/);
  }

  async confirm(message) {
    const dialog = this.page.locator('.bootstrap-dialog:visible').filter({ hasText: message });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', {
      name: 'OK',
      exact: true
    }).click();
  }

  async run(beforeMutation) {
    const {
      page, state, scenario
    } = this;
    if (!fs.existsSync(scenario.assignmentDocument)) throw new Error('PDF nota dinas KUPPBJ tidak ditemukan.');
    // Verify required preparation documents through the links rendered for this package.
    for (const name of [/Kerangka Acuan/, /Rancangan Kontrak/, /Uraian Singkat/]) {
      const href = await page.getByRole('link', { name }).getAttribute('href');
      const response = await page.request.get(new URL(href, page.url()).href);
      if (!response.ok() || !/\/dl\//.test(await response.text())) throw new Error(`Dokumen persiapan belum tersedia: ${name}`);
    }
    await beforeMutation();
    if (await page.locator('button#setuju').isVisible()) {
      await page.locator('button#setuju').click();
      await this.confirm('Apakah Anda yakin paket ini lengkap?');
    }
    const next = page.getByRole('button', { name: /Selanjutnya/ });
    await expect(next).toBeVisible({ timeout: 30000 });
    await next.click();
    await expect(page).toHaveURL(/step=3/);
    const choose = page.getByRole('link', { name: /Pilih Pokja Pemilihan/ });
    if (await choose.isVisible()) {
      await choose.click();
      const row = page.getByRole('row').filter({ hasText: scenario.pokjaTeam });
      await expect(row).toHaveCount(1);
      await row.getByRole('link', {
        name: 'Pilih',
        exact: true
      }).click();
    }
    await expect(page.locator('body')).toContainText(scenario.pokjaTeam);
    const fileName = path.basename(scenario.assignmentDocument);
    if (!await page.getByText(fileName, { exact: false }).isVisible()) {
      await new FormTenderPage(page).uploadSignedFile({
        page,
        packageId: state.packageId,
        absPath: scenario.assignmentDocument,
        saveUrl: new URL(`/spse/paket/${state.packageId}/uploadAttachment`, state.baseUrl).href,
        extraForm: { step: 3 },
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
    await expect(page.getByText(fileName, { exact: false })).toBeVisible();
    if (!await page.getByText('Sudah dikirim', { exact: false }).isVisible()) {
      await page.locator('#kirimEmailPokja').click();
      await this.confirm('Apakah Anda yakin akan mengirim pemberitahuan ini?');
    }
    await expect(page.getByText('Sudah dikirim', { exact: false })).toBeVisible({ timeout: 30000 });
    await page.locator('button#simpan').click();
    await expect(page.getByText(/Data Paket berhasil tersimpan/i)).toBeVisible({ timeout: 30000 });
    return this.verify();
  }

  async verify() {
    const {
      page, state, scenario
    } = this;
    await page.goto(new URL(`/spse/paket/${state.packageId}/edit?step=3`, state.baseUrl).href);
    await expect(page.locator('a[href*="access-management"]')).toContainText(scenario.kuppbjName);
    const body = page.locator('body');
    await expect(body).toContainText(state.packageName);
    await expect(body).toContainText(scenario.pokjaTeam);
    await expect(body).toContainText(path.basename(scenario.assignmentDocument));
    await expect(body).toContainText('Sudah dikirim');
    const text = await body.innerText();
    if (/Paket belum disampaikan ke Pokja Pemilihan/.test(text)) throw new Error('Paket belum diteruskan menurut status server.');
    const tenderId = text.match(/Kode Tender\s*:\s*(\S+)/)?.[1];
    if (!tenderId) throw new Error('Kode Tender belum ditemukan.');
    return {
      packageId: state.packageId,
      tenderId,
      pokja: scenario.pokjaTeam,
      emailStatus: 'SENT',
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString()
    };
  }
}
