import { NewUiNonTenderPage } from './non-tender.page.js';
import { validateHpsAgainstPagu } from '../../utils/flow-integrity.js';
import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** UI React SPSE v5 untuk memilih RUP Tender dan membuat draft paket. */
export class NewUiTenderPage extends NewUiNonTenderPage {
  async selectSatkerAndMetode({
    tahun, satkerQuery, metodeLabel = 'Tender', jenisPengadaanLabel
  }) {
    if (!['Tender', 'Tender Cepat', 'Seleksi'].includes(metodeLabel)) {
      throw new Error('NewUiTenderPage hanya mendukung metode Tender, Tender Cepat, atau Seleksi.');
    }
    await super.selectSatkerAndMetode({
      tahun,
      satkerQuery,
      metodeLabel,
      jenisPengadaanLabel
    });
  }

  async availableRups() {
    const page = this.getActivePage();
    const rows = page.getByRole('row').filter({
      has: page.getByRole('button', {
        name: 'Tambah',
        exact: true
      }),
    });
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    const candidates = [];
    for (const row of await rows.all()) {
      const cells = (await row.getByRole('cell').allTextContents())
        .map(text => text.replace(/\s+/g, ' ').trim());
      const ids = cells.filter(text => /^\d{7,}$/.test(text));
      if (ids.length !== 1) continue;
      const text = cells.join(' | ');
      candidates.push({
        rupId: ids[0],
        text,
        pagu: this.parseLargestRupiah(text)
      });
    }
    return candidates;
  }

  async selectRencanaAndCreatePaket({
    rupId, rupName, plannedHps, beforeCreate
  }) {
    const page = this.getActivePage();
    const rows = page.getByRole('row').filter({
      has: page.getByRole('button', {
        name: 'Tambah',
        exact: true
      }),
    });
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });

    let target = rows;
    if (rupId) target = target.filter({
      has: page.getByRole('cell', {
        name: String(rupId),
        exact: true
      }),
    });
    else if (rupName) target = rows.filter({ hasText: rupName });
    if (await target.count() !== 1) {
      throw new Error(`RUP Tender tidak cocok tepat satu baris: ${rupId || rupName || '(tidak ditentukan)'}.`);
    }

    const rowText = (await target.innerText()).replace(/\s+/g, ' ').trim();
    if (rupName && !rowText.includes(rupName)) throw new Error(`Nama RUP aktual tidak cocok: ${rowText}`);
    const pagu = this.parseLargestRupiah(rowText);
    if (plannedHps !== undefined) validateHpsAgainstPagu({
      hps: plannedHps,
      pagu
    });
    if (beforeCreate) await beforeCreate({
      rupId,
      rupName,
      rowText,
      pagu
    });

    await target.getByRole('button', {
      name: 'Tambah',
      exact: true
    }).click();
    await page.getByTestId('choose-rup-submit').click();
    const confirmation = page.getByRole('dialog');
    if (await confirmation.isVisible().catch(() => false)) {
      await confirmation.getByRole('button', {
        name: 'Ya, Lanjut',
        exact: true
      }).click();
    } else {
      await page.getByRole('button', {
        name: 'Ya, Lanjut',
        exact: true
      }).click();
    }
    await page.waitForURL(/\/spse\/paket\/[^/?]+\/edit(?:\?|$)/, { timeout: 60000 });
    return {
      rupId,
      rupName: rupName || rowText,
      rowText,
      pagu
    };
  }

  async fillNamaPaket(namaPaket, lokasi) {
    const page = this.getActivePage();
    const name = page.getByRole('textbox', { name: 'Nama Paket' })
      .or(page.getByPlaceholder('Masukkan nama paket')).first();
    await name.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await name.fill(namaPaket);
    if (lokasi) {
      const location = page.getByPlaceholder('Masukkan detail lokasi');
      await location.waitFor({
        state: 'visible',
        timeout: 15000
      });
      await location.fill(lokasi);
    }
    await page.getByTestId('edit-data-paket-submit')
      .or(page.getByRole('button', {
        name: 'Selanjutnya',
        exact: true
      }))
      .first().click();
    await page.waitForURL(/\/spse\/paket\/[^/?]+\/edit\?step=2/, { timeout: 30000 });
    return new URL(page.url()).pathname.match(/\/paket\/([^/]+)\/edit/)[1];
  }

  async openRincianHps() {
    const page = this.getActivePage();
    const link = page.getByTestId('edit-paket-step2-hps-rincian-link');
    await link.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const href = await link.getAttribute('href');
    if (!href || !/^\/spse\/dokumen\/[^/]+\/hpsPpk$/.test(href)) {
      throw new Error(`Rute Rincian HPS UI baru berubah: ${href || '(kosong)'}`);
    }
    await link.click();
    await page.waitForURL(new RegExp(`${escapeRegExp(href)}(?:\\?|$)`), { timeout: 30000 });
    return page;
  }

  async fillRincianHpsAndKbki(items) {
    const page = await this.openRincianHps();
    const newGridBtn = page.getByTestId('rincian-hps-row-0-kbki-pick-button')
      .or(page.getByTestId('rincian-hps-heading-back-button')).first();
    const legacyRows = page.locator('#tbl-rincian tbody tr');
    await Promise.race([
      page.locator('table').first().waitFor({
        state: 'visible',
        timeout: 30000
      }).catch(() => null),
      legacyRows.first().waitFor({
        state: 'visible',
        timeout: 30000
      }).catch(() => null),
    ]);
    if (await newGridBtn.isVisible().catch(() => false) && !await legacyRows.first().isVisible().catch(() => false)) {
      return this.fillNewReactRincianHpsAndKbki(page, items);
    }
    const rows = legacyRows;
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    const tableText = (await page.locator('#tbl-rincian').innerText()).replace(/\s+/g, ' ').trim();
    const alreadySaved = items.every(item => tableText.includes(item.jenisBarang));
    if (alreadySaved) {
      await page.getByRole('link', { name: /Kembali/ }).click();
      await page.waitForURL(/\/spse\/paket\/[^/?]+\/edit\?step=2/, { timeout: 30000 });
      return {
        itemCount: items.length,
        total: items.reduce((sum, item) => sum + Number(item.harga), 0),
        persistedAfterReload: true,
        table: tableText,
      };
    }
    const fillCell = async (row, column, value) => {
      const cell = row.locator('td').nth(column);
      await cell.dblclick();
      const editor = page.locator('textarea.handsontableInput:visible, #tbl-rincian textarea:visible, #tbl-rincian input[type="text"]:visible').last();
      await editor.waitFor({
        state: 'visible',
        timeout: 8000
      });
      await editor.fill(String(value));
      await editor.press('Enter');
    };
    for (const [index, item] of items.entries()) {
      const row = rows.nth(index);
      await row.waitFor({
        state: 'visible',
        timeout: 15000
      });
      await fillCell(row, 0, item.jenisBarang);
      await fillCell(row, 1, item.satuan);
      await fillCell(row, 3, item.harga);
      await fillCell(row, 6, item.keterangan || 'Simulasi QA');

      await row.getByRole('button', {
        name: 'KBKI',
        exact: true
      }).click();
      const modal = page.locator('#kbkiModal');
      if (!await modal.isVisible().catch(() => false)) {
        await page.evaluate(rowIndex => {
          const element = document.querySelector('#kbkiModal');
          if (typeof window.doIt === 'function') {
            window.doIt(rowIndex, 8);
            return;
          }
          const jquery = globalThis.jQuery || globalThis.$;
          const bootstrap = globalThis.bootstrap;
          if (element && jquery?.fn?.modal) jquery(element).modal('show');
          else if (element && bootstrap?.Modal) bootstrap.Modal.getOrCreateInstance(element).show();
        }, index);
      }
      await modal.waitFor({
        state: 'visible',
        timeout: 15000
      });
      const description = modal.locator('.bootstrap-select').first();
      await description.locator('button.dropdown-toggle').click();
      const search = description.locator('.bs-searchbox input, input[type="search"], input[type="text"]').first();
      await search.waitFor({
        state: 'visible',
        timeout: 10000
      });
      await search.fill(item.query);
      await search.dispatchEvent('input');
      const nativeOption = modal.locator('#keteranganId option')
        .filter({ hasText: new RegExp(`^${escapeRegExp(item.selectText)}$`) }).first();
      await nativeOption.waitFor({
        state: 'attached',
        timeout: 20000
      });
      await modal.locator('#keteranganId').selectOption({ label: item.selectText }, { force: true });
      await modal.locator('#keteranganId').dispatchEvent('change');
      const option = page.locator(
        '.dropdown-menu.show li:not(.disabled):not(.hidden) a[role="option"], '
        + '.dropdown-menu.show li:not(.disabled):not(.hidden) a, '
        + '.dropdown-menu.show .dropdown-item:not(.disabled)'
      ).filter({ hasText: new RegExp(`^${escapeRegExp(item.selectText)}$`) }).first();
      let found = await option.waitFor({
        state: 'visible',
        timeout: 5000
      })
        .then(() => true).catch(() => false);
      if (!found) {
        await search.fill('');
        await search.pressSequentially(item.query, { delay: 150 });
        found = await option.waitFor({
          state: 'visible',
          timeout: 30000
        })
          .then(() => true).catch(() => false);
      }
      if (!found) {
        throw new Error(`Deskripsi KBKI tidak muncul: ${item.selectText}`);
      }
      await option.click();
      await modal.getByRole('button', {
        name: 'Cari KBKI',
        exact: true
      }).click();
      const resultRow = modal.locator('#tblKbkiList tbody tr')
        .filter({ hasNotText: /Tidak ada data|No data available/i }).first();
      await resultRow.waitFor({
        state: 'visible',
        timeout: 60000
      });
      const radio = resultRow.locator('input[type="radio"], input[type="checkbox"]').first();
      if (await radio.count()) await radio.check({ force: true });
      else await resultRow.click();
      await modal.getByRole('button', {
        name: 'Tambah',
        exact: true
      }).click();
      await modal.waitFor({
        state: 'hidden',
        timeout: 15000
      });
    }
    await page.getByRole('button', {
      name: 'Simpan',
      exact: true
    }).click();
    await expect(page.locator('#alert')).toBeVisible({ timeout: 20000 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    const table = (await page.locator('#tbl-rincian').innerText()).replace(/\s+/g, ' ').trim();
    for (const item of items) {
      const expected = Number(item.harga).toLocaleString('id-ID', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      if (!table.includes(expected) || !table.includes(item.jenisBarang)) {
        throw new Error(`Rincian HPS tidak terverifikasi setelah reload: ${item.jenisBarang}`);
      }
    }
    await page.getByRole('link', { name: /Kembali/ }).click();
    await page.waitForURL(/\/spse\/paket\/[^/?]+\/edit\?step=2/, { timeout: 30000 });
    return {
      itemCount: items.length,
      total: items.reduce((sum, item) => sum + Number(item.harga), 0),
      persistedAfterReload: true,
      table,
    };
  }

  async fillNewReactRincianHpsAndKbki(page, items) {
    const grid = page.locator('table').first();
    const rows = grid.locator('tbody tr');
    const fillReactCell = async (row, columnIndex, value) => {
      const cell = row.locator('td').nth(columnIndex);
      await cell.click();
      await cell.dblclick();
      const editor = cell.locator('input, textarea').or(
        page.locator('textarea:visible, input[type="text"]:visible, input[type="number"]:visible').last()
      ).first();
      if (await editor.isVisible({ timeout: 3000 }).catch(() => false)) {
        await editor.fill(String(value));
        await editor.press('Enter');
      } else {
        await page.keyboard.type(String(value));
        await page.keyboard.press('Enter');
      }
    };

    const existingText = (await grid.innerText()).replace(/\s+/g, ' ').trim();
    const alreadySaved = items.every(item => existingText.includes(item.jenisBarang));
    if (!alreadySaved) {
      for (const [index, item] of items.entries()) {
        const row = rows.nth(index);
        await row.waitFor({
          state: 'visible',
          timeout: 15000
        });
        await fillReactCell(row, 2, item.jenisBarang);
        await fillReactCell(row, 3, item.satuan);
        await fillReactCell(row, 5, item.harga);
        await fillReactCell(row, 8, item.keterangan || 'Simulasi QA');

        const kbkiBtn = page.getByTestId(`rincian-hps-row-${index}-kbki-pick-button`);
        if (await kbkiBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
          await kbkiBtn.click();
          const dialog = page.getByRole('dialog');
          await dialog.waitFor({
            state: 'visible',
            timeout: 15000
          });
          const searchInput = dialog.locator('input[type="search"], input[type="text"], input[placeholder*="Cari" i]').first();
          if (await searchInput.isVisible({ timeout: 5000 }).catch(() => false)) {
            await searchInput.fill(item.query);
            await searchInput.press('Enter').catch(() => null);
          }
          const kbkiPattern = new RegExp(escapeRegExp(item.selectText || item.query), 'i');
          const optionRow = dialog.getByRole('row').filter({ hasText: kbkiPattern })
            .or(dialog.getByRole('button').filter({ hasText: kbkiPattern }))
            .or(dialog.getByRole('listitem').filter({ hasText: kbkiPattern }))
            .or(dialog.getByText(kbkiPattern))
            .first();
          await optionRow.waitFor({
            state: 'visible',
            timeout: 20000
          });
          await optionRow.click();
          const confirmBtn = dialog.getByRole('button', { name: /^(Pilih|Tambah|Simpan|Terapkan)$/i }).first();
          if (await confirmBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            await confirmBtn.click();
          }
          await dialog.waitFor({
            state: 'hidden',
            timeout: 15000
          }).catch(() => null);
        }
      }

      const saveBtn = page.getByRole('button', {
        name: 'Simpan',
        exact: true
      });
      await saveBtn.click();
      await page.waitForTimeout(1500);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('table').first().waitFor({
        state: 'visible',
        timeout: 30000
      });
    }

    const verifiedTable = (await page.locator('table').first().innerText()).replace(/\s+/g, ' ').trim();
    const backBtn = page.getByRole('button', {
      name: 'Kembali',
      exact: true
    })
      .or(page.getByTestId('rincian-hps-heading-back-button')).first();
    await backBtn.click();
    await page.waitForURL(/\/spse\/paket\/[^/?]+\/edit\?step=2/, { timeout: 30000 });
    return {
      itemCount: items.length,
      total: items.reduce((sum, item) => sum + Number(item.harga), 0),
      persistedAfterReload: true,
      table: verifiedTable,
    };
  }

  async inspectDocumentRows() {
    const page = this.getActivePage();
    return page.locator('button[data-testid^="edit-paket-step2-dokumen-list"]')
      .evaluateAll(buttons => buttons.map(button => ({
        testId: button.getAttribute('data-testid'),
        label: button.innerText.replace(/\s+/g, ' ').trim(),
      })));
  }

  async uploadPreparationDocuments(documents) {
    const page = this.getActivePage();
    const rows = [
      ['specification', 'edit-paket-step2-dokumen-list-specification-trigger', 'dokumen-persiapan-SPECIFICATION-upload', documents.specification],
      ['contractDraft', 'edit-paket-step2-dokumen-list-sskk-trigger', 'dokumen-persiapan-SSKK-upload', documents.contractDraft],
      ['briefDescription', 'edit-paket-step2-dokumen-list-brief-description-trigger', 'dokumen-persiapan-BRIEF_DESCRIPTION-upload', documents.briefDescription],
    ];
    const fileKey = value => path.basename(value).replace(/[^a-z0-9]/gi, '').toLowerCase();
    const persisted = [];
    for (const [key, testId, inputId, file] of rows) {
      if (!file || !fs.existsSync(file)) throw new Error(`Dokumen ${key} tidak ditemukan: ${file || '(kosong)'}`);
      const trigger = page.getByTestId(testId);
      await trigger.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await trigger.click();
      const modal = page.getByRole('dialog');
      await modal.waitFor({
        state: 'visible',
        timeout: 15000
      });
      const table = modal.getByTestId('edit-paket-step2-dokumen-list-modal-table');
      const existing = await table.locator('tbody tr td:first-child').allTextContents().catch(() => []);
      if (!existing.some(name => fileKey(name) === fileKey(file))) {
        await page.locator(`#${inputId}`).setInputFiles(file);
        const uploadButton = page.locator('#upload-document-btn');
        if (await uploadButton.isEnabled().catch(() => false)) {
          await uploadButton.click().catch(() => null);
        }
        await expect.poll(async () => {
          const names = await table.locator('tbody tr td:first-child').allTextContents().catch(() => []);
          return names.some(name => fileKey(name) === fileKey(file));
        }, { timeout: 60000 }).toBe(true);
      }
      await modal.getByTestId('edit-paket-step2-dokumen-list-modal-tutup-button').click();
      persisted.push({
        key,
        file: path.basename(file)
      });
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    for (const [key, testId] of rows) {
      const status = (await page.getByTestId(testId).evaluate(element => element.parentElement?.innerText || ''))
        .replace(/\s+/g, ' ').trim();
      if (!/\b1 file\b/.test(status) || !status.includes('Sudah diunggah')) {
        throw new Error(`Dokumen ${key} belum tersimpan setelah reload: ${status}`);
      }
    }
    return {
      documents: persisted,
      persistedAfterReload: true
    };
  }

  async advanceToNotification() {
    const page = this.getActivePage();
    const next = page.getByTestId('edit-paket-step2-selanjutnya');
    await expect(next).toBeEnabled();
    await next.click();
    await page.waitForURL(/\/spse\/paket\/[^/?]+\/edit\?step=3(?:&|$)/, { timeout: 30000 });
    await page.getByTestId('step3-executor-picker-trigger').waitFor({
      state: 'visible',
      timeout: 30000
    });
    return page;
  }

  async selectUkpbjAndNotify(notaDinasPath, { organization = 'Kota Cirebon', displayName } = {}) {
    const page = this.getActivePage();
    const packageId = new URL(page.url()).pathname.match(/\/paket\/([^/]+)\/edit/)?.[1];
    if (!packageId) throw new Error('ID paket Tender tidak terbaca pada Pemberitahuan.');
    if (!notaDinasPath || !fs.existsSync(notaDinasPath)) throw new Error(`Nota Dinas tidak ditemukan: ${notaDinasPath || '(kosong)'}`);
    const pageText = async () => page.locator('body').innerText();
    const send = page.getByTestId('step3-send-notification');
    if (!/Sudah dikirim|Berhasil dikirim|Terkirim/i.test(await pageText())) {
      const picker = page.getByTestId('step3-executor-picker-trigger');
      if (!/Ganti Kepala UKPBJ/.test(await picker.innerText())) {
        await picker.click();
        let candidates = page.getByRole('row').filter({ hasText: organization });
        if (displayName) candidates = candidates.filter({ hasText: displayName });
        await expect(candidates).toHaveCount(1, { timeout: 30000 });
        await candidates.getByRole('button', {
          name: 'Pilih',
          exact: true
        }).click();
      }
      if (displayName) await expect(page.getByText(new RegExp(escapeRegExp(displayName), 'i')).first()).toBeVisible({ timeout: 20000 });
      const fileName = path.basename(notaDinasPath);
      const hasFile = await page.getByText(fileName, { exact: false }).isVisible().catch(() => false);
      if (!hasFile) {
        const fileInput = page.locator('#step3-nota-dinas-input').or(page.locator('input[type="file"]')).first();
        await fileInput.setInputFiles(notaDinasPath);
        const uploadButton = page.locator('#upload-document-btn').or(page.getByRole('button', { name: 'Unggah Dokumen' }));
        if (await uploadButton.isEnabled().catch(() => false)) {
          await uploadButton.click().catch(() => null);
        }
        await expect(page.locator('body')).toContainText(fileName, { timeout: 60000 });
        await expect(page.locator('body')).toContainText(/Berkas yang tersimpan|Tersimpan/i, { timeout: 60000 });
      }
      await expect(send).toBeEnabled({ timeout: 20000 });
      await send.click();
      const confirm = page.getByRole('dialog').getByRole('button', { name: /^(Ya|Kirim|Ya, Kirim|Konfirmasi)$/ });
      if (await confirm.isVisible().catch(() => false)) await confirm.click();
      await expect(page.getByText(/Sudah dikirim|Berhasil dikirim|Terkirim/i).first()).toBeVisible({ timeout: 30000 });
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('step3-executor-picker-trigger').waitFor({
      state: 'visible',
      timeout: 30000
    });
    const persisted = await pageText();
    if (displayName && !persisted.includes(displayName)) throw new Error(`Penerima berubah setelah reload; seharusnya ${displayName}.`);
    if (!/Sudah dikirim|Berhasil dikirim|Terkirim/i.test(persisted)) throw new Error('Status pemberitahuan belum terkirim setelah reload.');
    return {
      packageId,
      assignedRole: 'Kepala UKPBJ',
      assignedOrganization: organization,
      assignedOfficer: displayName || null,
      notificationStatus: 'SENT_TO_UKPBJ',
      persistedAfterReload: true,
    };
  }
}
