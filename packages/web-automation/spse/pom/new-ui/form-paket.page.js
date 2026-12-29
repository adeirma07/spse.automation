import { FormPaketPage } from '../paket/form-paket.page.js';
import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { captureGuideStep } from '../../utils/guide-capture.js';

/** Page object khusus form paket React/New UI. */
export class NewUiFormPaketPage extends FormPaketPage {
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
    const pilihPpBtn = page.getByRole('button', {
      name: 'Pilih Pejabat Pengadaan',
      exact: true
    });
    await page.getByRole('region', {
      name: 'Pemberitahuan',
      exact: true
    }).waitFor();
    await role.or(assigned).or(pilihPpBtn).waitFor({
      state: 'visible',
      timeout: 30000
    });
    let selectedRow;
    if (!await assigned.isVisible()) {
      if (await role.isVisible().catch(() => false)) {
        await role.click();
        await page.getByRole('option', { name: /^Pejabat Pengadaan\b/ }).click();
      }
      await pilihPpBtn.click();
      const dialog = page.getByRole('dialog', {
        name: 'Pilih Pejabat Pengadaan',
        exact: true
      });
      await dialog.getByPlaceholder('Cari nama Pejabat Pengadaan').fill(name);
      const escapeRegex = val => val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const namePattern = new RegExp(`^\\s*${escapeRegex(name)}\\s*$`, 'i');
      const row = dialog.getByRole('row')
        .filter({ has: page.getByRole('cell', { name: namePattern }) })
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
      instruction: 'Penugasan PP tersimpan setelah reload',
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
        instruction: 'Kirim pemberitahuan penugasan kepada PP',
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
      instruction: 'Penugasan dan pemberitahuan PP terverifikasi',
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

  async selectPejabatAndSubmit(filePath, options = {}) {
    if (process.env.SPSE_ASSIGN_TO_PP === 'true' || process.env.SPSE_OAP_PP_E2E === 'true') {
      return this.assignProcurementOfficer({
        name: process.env.SPSE_PP_DISPLAY_NAME,
        organization: process.env.SPSE_PP_ORGANIZATION,
        workUnit: process.env.SPSE_PP_WORK_UNIT,
        document: filePath,
      });
    }
    const page = this.getActivePage();
    const id = new URL(page.url()).pathname.match(/paketnontender\/([^/]+)\/edit/)?.[1];
    if (!id) throw new Error('ID draft pemberitahuan tidak tersedia.');
    const role = page.getByRole('combobox', { name: /Jenis Penanggung Jawab/i });
    await page.getByRole('region', {
      name: 'Pemberitahuan',
      exact: true
    }).waitFor();
    const assigned = page.getByRole('button', {
      name: 'Ganti Kepala UKPBJ',
      exact: true
    });
    await page.getByRole('button', { name: /^(Pilih Kepala UKPBJ|Pilih Penanggung Jawab|Ganti Kepala UKPBJ)$/ }).waitFor();
    if (!await assigned.isVisible()) {
      await role.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await role.click();
      await page.getByRole('option', { name: /^Kepala UKPBJ\b/ }).click();
      await page.getByRole('button', {
        name: 'Pilih Kepala UKPBJ',
        exact: true
      }).click();
      let row = page.getByRole('row').filter({ hasText: options.ukpbjOrganization || 'KOTA CIREBON' });
      if (process.env.SPSE_UKPBJ_DISPLAY_NAME?.trim()) {
        row = row.filter({
          has: page.getByRole('cell', {
            name: process.env.SPSE_UKPBJ_DISPLAY_NAME.trim(),
            exact: true,
          })
        });
      }
      const pick = row.getByRole('button', {
        name: 'Pilih',
        exact: true
      })
        .or(row.getByRole('link', {
          name: 'Pilih',
          exact: true
        }));
      await pick.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await pick.click();
    }
    await expect(assigned).toBeVisible();
    const name = await page.getByRole('definition').first().innerText();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(assigned).toBeVisible();
    if (!await page.getByText('datatest.pdf', { exact: false }).first().isVisible()) {
      await this.uploadSignedFile({
        page,
        packageId: id,
        absPath: filePath,
        saveUrl: `${new URL(page.url()).origin}/spse/paketnontender/${id}/uploadAttachment`,
        extraForm: { step: 1 },
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
    const sent = page.getByText(/Sudah dikirim|Berhasil dikirim/).first();
    const send = page.getByRole('button', {
      name: 'Kirim Email',
      exact: true
    });
    await expect(page.getByText('datatest.pdf', { exact: false }).first()).toBeVisible();
    if (!await sent.isVisible()) {
      await expect(send).toBeEnabled({ timeout: 30000 });
      await send.click();
      const dialog = page.getByRole('dialog');
      if (await dialog.isVisible()) {
        await dialog.getByRole('button', { name: /^(Ya|OK|Kirim|Ya, Kirim|Konfirmasi)$/ }).click();
      }
      await expect(sent).toBeVisible({ timeout: 30000 });
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(sent).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('definition').first()).toHaveText(name);
    return {
      packageId: id,
      packageUrl: page.url(),
      assignedRole: 'Kepala UKPBJ',
      assignedOrganization: options.ukpbjOrganization || 'KOTA CIREBON',
      assignedOfficer: name,
      status: 'SENT_TO_UKPBJ',
    };
  }

  async fillRincianHPSAndKBKI(items) {
    if (!process.env.SPSE_OAP_DRAFT_ID) return super.fillRincianHPSAndKBKI(items);
    const page = this.getActivePage();
    await page.getByRole('link', {
      name: 'Rincian HPS',
      exact: true
    }).click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    const rows = page.locator('#tbl-rincian tbody tr');
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    if (!(await rows.first().locator('td').first().innerText()).trim()) {
      await page.getByRole('link', { name: /Kembali/ }).click();
      return super.fillRincianHPSAndKBKI(items);
    }
    for (const [index, item] of items.entries()) {
      const cells = rows.nth(index).locator('td');
      await expect(cells.nth(0)).toHaveText(item.jenisBarang);
      await expect(cells.nth(1)).toHaveText(item.satuan);
      await expect(cells.nth(3)).toHaveText(Number(item.harga).toLocaleString('id-ID', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }));
      await expect(cells.nth(8)).toHaveText(/\d+\s*-\s*\d+/);
    }
    const text = await page.locator('#tbl-rincian').innerText();
    await page.getByRole('link', { name: /Kembali/ }).click();
    return {
      expectedTotal: items.reduce((total, item) => total + Number(item.harga), 0),
      itemCount: items.length,
      persistedAfterReload: true,
      persistedTableText: text.replace(/\s+/g, ' ').trim(),
      verifiedAt: new Date().toISOString(),
    };
  }

  async uploadDokumenLampiran(filePath) {
    if (!fs.existsSync(filePath)) throw new Error(`File upload tidak tersedia: ${filePath}`);
    const page = this.getActivePage();
    const id = new URL(page.url()).pathname.match(/paketnontender\/([^/]+)\/edit/)?.[1];
    if (!id) throw new Error('ID draft pada UI baru tidak terbaca.');
    for (const [action, label] of [
      ['spekPpkSubmit', /Kerangka Acuan Kerja/],
      ['uploadSskkSubmit', /Rancangan Kontrak/],
      ['uploadUraianSubmit', /Uraian Singkat Pekerjaan/],
    ]) {
      const documentRow = page.getByRole('listitem').filter({ hasText: label });
      await documentRow.waitFor({
        state: 'visible',
        timeout: 30000
      });
      const current = await documentRow.innerText();
      if (/\b[1-9]\d* file\b/.test(current) && current.includes('Sudah diunggah')) continue;
      await this.uploadSignedFile({
        page,
        packageId: id,
        absPath: filePath,
        saveUrl: `${new URL(page.url()).origin}/spse/dokumennontender/${id}/${action}`,
        authorize: true,
      });
    }
    const apBasisTrigger = page.getByTestId('edit-paket-step2-dokumen-dasar-direct-appointment-basis-trigger');
    if (await apBasisTrigger.isVisible({ timeout: 2000 }).catch(() => false)) {
      const currentAp = await apBasisTrigger.innerText();
      if (!(/\b[1-9]\d* file\b/.test(currentAp) && currentAp.includes('Sudah diunggah'))) {
        await apBasisTrigger.click();
        const apDialog = page.getByRole('dialog');
        await apDialog.waitFor({
          state: 'visible',
          timeout: 30000
        });
        await apDialog.locator('input[type="file"]').first().setInputFiles(filePath);
        await apDialog.getByText(path.basename(filePath), { exact: false }).first().waitFor({
          state: 'visible',
          timeout: 30000
        });
        await apDialog.getByRole('button', {
          name: 'Tutup',
          exact: true
        }).click();
        await apDialog.waitFor({
          state: 'hidden',
          timeout: 15000
        });
      }
    }
    const hpsSupportRow = page.getByRole('listitem').filter({ hasText: /Data Dukung HPS/i });
    if (await hpsSupportRow.isVisible({ timeout: 2000 }).catch(() => false)) {
      const currentHps = await hpsSupportRow.innerText();
      if (!(/\b[1-9]\d* file\b/.test(currentHps) && currentHps.includes('Sudah diunggah'))) {
        await this.uploadSignedFile({
          page,
          packageId: id,
          absPath: filePath,
          saveUrl: `${new URL(page.url()).origin}/spse/dokumennontender/${id}/surveyPpkSumbit`,
          authorize: true,
        });
      }
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    const documents = [/Kerangka Acuan Kerja/, /Rancangan Kontrak/, /Uraian Singkat Pekerjaan/];
    if (await hpsSupportRow.isVisible({ timeout: 2000 }).catch(() => false)) {
      documents.push(/Data Dukung HPS/i);
    }
    if (await apBasisTrigger.isVisible({ timeout: 2000 }).catch(() => false)) {
      await expect(apBasisTrigger).not.toContainText('Belum diunggah', { timeout: 30000 });
    }
    for (const name of documents) {
      const row = page.getByRole('listitem').filter({ hasText: name });
      await expect(row).not.toContainText('Belum diunggah', { timeout: 30000 });
    }
    if (process.env.SPSE_PACKAGE_OAP === 'true') {
      await expect(page.getByRole('checkbox', { name: /Afirmasi OAP/i })).toBeChecked();
    }
    await page.getByRole('button', {
      name: 'Pemberitahuan',
      exact: true
    }).click();
    await page.waitForURL(/step=3/, { timeout: 30000 });
  }

  async selectOap() {
    const page = this.getActivePage();
    const checkbox = page.getByRole('checkbox', { name: /Afirmasi OAP/i });
    await checkbox.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await expect(checkbox).toBeEnabled();
    await expect(checkbox).not.toHaveAttribute('aria-busy', 'true');
    if (!await checkbox.isChecked()) {
      // React commits the checked state asynchronously. Click once and wait
      // for the state rather than relying on check()'s immediate assertion.
      await checkbox.click();
    }
    await expect(checkbox).toBeChecked({ timeout: 30000 });
    await expect(checkbox).not.toHaveAttribute('aria-busy', 'true', { timeout: 30000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(checkbox).toBeChecked({ timeout: 30000 });
  }

  async fillNamaPaket(namaPaket) {
    const page = this.getActivePage();
    await page.bringToFront().catch(() => null);
    const input = page.getByRole('textbox', { name: 'Nama Paket' })
      .or(page.getByPlaceholder('Masukkan nama paket')).first();
    await input.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await input.fill(namaPaket);
    await input.blur();
    const appointmentType = page.getByRole('radiogroup', { name: 'Kategori Penunjukan Langsung Arahan Presiden', });
    const wantAp = process.env.SPSE_PACKAGE_AP === 'true';
    if (await appointmentType.isVisible()) {
      if (wantAp) {
        await appointmentType.getByRole('radio', {
          name: 'Ya',
          exact: true
        }).check();
      } else if (!await appointmentType.getByRole('radio', { checked: true }).count()) {
        await appointmentType.getByRole('radio', {
          name: 'Tidak',
          exact: true
        }).check();
      }
    } else if (wantAp) {
      throw new Error('Radiogroup Kategori Penunjukan Langsung Arahan Presiden tidak tersedia untuk metode ini.');
    }
    await page.getByTestId('edit-data-paket-submit')
      .or(page.getByRole('button', {
        name: 'Selanjutnya',
        exact: true
      }))
      .first().click();
    await page.waitForURL(/step=2/, { timeout: 30000 });
  }
}
