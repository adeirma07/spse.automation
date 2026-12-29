import fs from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';

export class NewUiTenderAssignmentPage {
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
    const url = new URL(`/spse/paket/${state.packageId}/edit?step=3&legacy=true`, state.baseUrl);
    const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    if (!response?.ok()) throw new Error(`Halaman penugasan UKPBJ HTTP ${response?.status()}`);
    await expect(page.locator('a[href*="access-management"]')).toContainText(scenario.kuppbjName);
    await expect(page.locator('body')).toContainText(state.packageName);
    await expect(page.locator('body')).toContainText(state.rupId);
  }

  async choosePokja() {
    const {
      page, state, scenario
    } = this;
    const chooseLink = page.getByRole('link', { name: /Pilih Pokja Pemilihan/i });
    if (await chooseLink.isVisible().catch(() => false)) {
      await chooseLink.click();
      await expect(page.locator('body')).toContainText(state.packageName);
      await expect(page.locator('body')).toContainText(scenario.rupWorkUnit);
      await expect(page.locator('body')).toContainText(/Kota Cirebon/i);
      const row = page.getByRole('row').filter({ hasText: scenario.pokjaTeam });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(scenario.pokjaMembers[0]);
      await expect(row).toContainText(scenario.pokjaMembers[1]);
      await expect(row).toContainText(scenario.pokjaMembers[2]);
      await row.getByRole('link', {
        name: 'Pilih',
        exact: true
      }).click();
    }

    // Selecting a group opens the current React notification page.
    const notificationUrl = new URL(`/spse/paket/${state.packageId}/edit?step=3`, state.baseUrl);
    await page.goto(notificationUrl.href, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toContainText(state.packageName);
    await expect(page.locator('body')).toContainText(scenario.pokjaTeam);
  }

  async run(beforeMutation) {
    const page = this.page;
    const scenario = this.scenario;
    if (!fs.existsSync(scenario.assignmentDocument)) throw new Error('Nota dinas UKPBJ tidak ditemukan.');
    await beforeMutation();
    await this.choosePokja();

    const body = page.locator('body');
    const fileName = path.basename(scenario.assignmentDocument);
    if (!await body.getByText(fileName, { exact: false }).isVisible().catch(() => false)) {
      await page.locator('#step3-nota-dinas-input').setInputFiles(scenario.assignmentDocument);
      await expect(body).toContainText(fileName, { timeout: 60000 });
      await expect(body).toContainText('Berkas yang tersimpan pada paket', { timeout: 60000 });
    }

    if (!await body.getByText(/Sudah dikirim ke/i).isVisible().catch(() => false)) {
      const send = page.getByRole('button', {
        name: 'Kirim Email',
        exact: true
      });
      await expect(send).toBeEnabled();
      await send.click();
      await expect(body).toContainText(/Apakah Anda yakin akan mengirim pemberitahuan ini\?/);
      await page.getByRole('button', {
        name: 'Ya, Kirim',
        exact: true
      }).click();
      await expect(body).toContainText(`Sudah dikirim ke ${scenario.pokjaTeam}`, { timeout: 60000 });
    }
    return this.verify();
  }

  async verify() {
    const {
      page, state, scenario
    } = this;
    await page.reload({ waitUntil: 'domcontentloaded' });
    const body = page.locator('body');
    await expect(body).toContainText(state.packageName);
    await expect(body).toContainText(state.rupId);
    await expect(body).toContainText(scenario.pokjaTeam);
    const originalFileName = path.basename(scenario.assignmentDocument);
    const strippedFileName = originalFileName.replace(/[^a-z\d.]/gi, '').toLowerCase();
    const normalizedBody = (await body.innerText()).replace(/[^a-z\d.]/gi, '').toLowerCase();
    if (!normalizedBody.includes(strippedFileName)) {
      throw new Error(`Nota dinas UKPBJ belum tampil setelah reload: ${originalFileName}`);
    }
    const storedFileName = (await body.innerText()).includes(originalFileName) ? originalFileName : strippedFileName;
    await expect(body).toContainText(`Sudah dikirim ke ${scenario.pokjaTeam}`);
    const text = await body.innerText();
    const tenderId = text.match(/Kode Tender\s*\n\s*(\S+)/)?.[1];
    if (!tenderId) throw new Error('Kode Tender belum ditemukan setelah reload.');
    return {
      packageId: state.packageId,
      tenderId,
      pokja: scenario.pokjaTeam,
      assignmentNote: storedFileName,
      emailStatus: 'SENT',
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString(),
    };
  }
}
