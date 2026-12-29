import path from 'node:path';
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { NewUiFormPaketPage } from './form-paket.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

export class OapPpAssignmentPage extends NewUiFormPaketPage {
  async assignProcurementOfficer({
    name, organization, workUnit, document
  }) {
    if (![name, organization, workUnit].every(value => value?.trim())) {
      throw new Error('Nama, instansi, dan satker PP wajib eksplisit.');
    }
    if (!fs.existsSync(document)) throw new Error('Nota dinas QA tidak tersedia.');
    const page = this.getActivePage();
    const id = new URL(page.url()).pathname.match(/paketnontender\/([^/]+)\/edit/)?.[1];
    if (!id) throw new Error('ID draft PP tidak tersedia.');
    const role = page.getByRole('combobox', { name: /Jenis Penanggung Jawab/i });
    const assigned = page.getByRole('button', {
      name: 'Ganti Pejabat Pengadaan',
      exact: true
    });
    await page.getByRole('region', {
      name: 'Pemberitahuan',
      exact: true
    }).waitFor();
    await role.or(assigned).waitFor({
      state: 'visible',
      timeout: 30000
    });
    let selectedRow;
    if (!await assigned.isVisible()) {
      await role.click();
      await page.getByRole('option', { name: /^Pejabat Pengadaan\b/ }).click();
      await page.getByRole('button', {
        name: 'Pilih Pejabat Pengadaan',
        exact: true
      }).click();
      const dialog = page.getByRole('dialog', {
        name: 'Pilih Pejabat Pengadaan',
        exact: true
      });
      await dialog.getByPlaceholder('Cari nama Pejabat Pengadaan').fill(name);
      const escapeRegex = val => val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const row = dialog.getByRole('row')
        .filter({ has: page.getByRole('cell', { name: new RegExp(`^\\s*${escapeRegex(name)}\\s*$`, 'i') }) })
        .filter({ has: page.getByRole('cell', { name: new RegExp(`^\\s*${escapeRegex(organization)}\\s*$`, 'i') }) })
        .filter({ has: page.getByRole('cell', { name: new RegExp(`^\\s*${escapeRegex(workUnit)}\\s*$`, 'i') }) });
      await expect(row).toHaveCount(1);
      selectedRow = await row.innerText();
      await captureGuideStep(page, {
        instruction: `Pilih PP ${name} pada satker ${workUnit}`,
        target: row,
        expected: 'Nama, instansi, dan satker PP cocok sebelum penugasan.',
      });
      await row.getByRole('button', {
        name: 'Pilih',
        exact: true
      }).click();
      await expect(dialog).toBeHidden();
    }
    const nameRegex = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    await expect(assigned).toBeVisible();
    await expect(page.getByTestId('step3-executor-row').getByRole('definition').filter({ hasText: nameRegex })).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(assigned).toBeVisible();
    await expect(page.getByTestId('step3-executor-row').getByRole('definition').filter({ hasText: nameRegex })).toBeVisible();
    let assignedBody = await page.getByRole('region', {
      name: 'Pemberitahuan',
      exact: true
    }).innerText();
    // Satker metadata loads separately from the persisted officer name.
    if (!selectedRow) {
      await expect.poll(async () => {
        assignedBody = await page.getByRole('region', {
          name: 'Pemberitahuan',
          exact: true
        }).innerText();
        return assignedBody;
      }, { timeout: 30000 }).toContain(workUnit);
    }
    await captureGuideStep(page, {
      instruction: 'Penugasan PP DKI tersimpan setelah reload',
      action: 'Validasi',
      expected: 'Nama PP yang dipilih tetap terpasang.'
    });
    if (!await page.getByText(path.basename(document), { exact: false }).first().isVisible()) {
      await this.uploadSignedFile({
        page,
        packageId: id,
        absPath: document,
        saveUrl: `${new URL(page.url()).origin}/spse/paketnontender/${id}/uploadAttachment`,
        extraForm: { step: 1 }
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
    const sent = page.getByText(/Sudah dikirim|Berhasil dikirim/).first();
    if (!await sent.isVisible()) {
      const send = page.getByRole('button', {
        name: 'Kirim Email',
        exact: true
      });
      await expect(send).toBeEnabled();
      await captureGuideStep(page, {
        instruction: 'Kirim pemberitahuan penugasan kepada PP DKI',
        target: send,
        expected: 'Pemberitahuan terkirim untuk PP yang telah diverifikasi.'
      });
      await send.click();
      const dialog = page.getByRole('dialog');
      if (await dialog.isVisible()) await dialog.getByRole('button', { name: /^(Ya|OK|Kirim|Ya, Kirim|Konfirmasi)$/ }).click();
      await expect(sent).toBeVisible({ timeout: 30000 });
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(sent).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('step3-executor-row').getByRole('definition').filter({ hasText: nameRegex })).toBeVisible();
    let persistedBody;
    await expect.poll(async () => {
      persistedBody = await page.getByRole('region', {
        name: 'Pemberitahuan',
        exact: true
      }).innerText();
      return persistedBody;
    }, { timeout: 30000 }).toContain(workUnit);
    const procurementPackageId = persistedBody.match(/Kode Non Tender\s+([A-Z0-9]{26})/)?.[1];
    if (!procurementPackageId) throw new Error('ID Non Tender dari bukti penugasan tidak terbaca.');
    await captureGuideStep(page, {
      instruction: 'Penugasan dan pemberitahuan PP DKI terverifikasi',
      action: 'Validasi',
      expected: 'PP yang tepat tetap tersimpan dan pemberitahuan sudah dikirim.'
    });
    return {
      packageId: id,
      procurementPackageId,
      packageUrl: page.url(),
      assignedRole: 'Pejabat Pengadaan',
      assignedOfficer: name,
      assignedOrganization: organization,
      assignedWorkUnit: workUnit,
      selectedRow,
      assignedBody,
      persistedBody,
      status: 'SENT_TO_PROCUREMENT_OFFICER',
      verifiedAt: new Date().toISOString()
    };
  }
}
