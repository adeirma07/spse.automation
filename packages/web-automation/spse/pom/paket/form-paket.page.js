import { verifyUploadDownload } from '../../utils/verify-upload-download.js';
import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import fs from 'fs';
import path from 'path';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { usesNewSpseUi } from '../../utils/ui-mode.js';

export class FormPaketPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    this.activePage = null;
  }

  getActivePage() {
    if (this.activePage && !this.activePage.isClosed()) {
      return this.activePage;
    }
    const pages = this.page.context().pages().filter((page) => !page.isClosed());
    const editPage = pages.filter((page) =>
      /\/spse\/paketnontender\/[^/?]+\/edit(?:\?|$)/.test(page.url())
      || page.url().includes('paketplctr')
    ).at(-1);
    this.activePage = editPage || (
      pages.length > 0 ? pages[pages.length - 1] : this.page
    );
    return this.activePage;
  }

  async fillNamaPaket(namaPaket) {
    const page = this.getActivePage();
    await page.bringToFront().catch(() => null);

    const namaPaketInput = page.locator(
      'textarea[name="paket.pkt_nama"], input[name="paket.pkt_nama"], #paket_pkt_nama, [name*="pkt_nama"]'
    ).first();
    const selanjutnyaButton = page.locator('button:has-text("Selanjutnya"), a:has-text("Selanjutnya"), input[value*="Selanjutnya" i]').first();

    if (await namaPaketInput.isVisible({ timeout: 15000 }).catch(() => false)) {
      this.activePage = page;
      await captureGuideStep(page, {
        instruction: 'Isi Nama Paket Non Tender',
        action: 'Isi',
        target: namaPaketInput,
        expected: 'Nama paket tampil pada draft.'
      });
      await namaPaketInput.clear().catch(() => null);
      await namaPaketInput.fill(namaPaket);
      await page.waitForTimeout(1000);

      if (await selanjutnyaButton.isVisible({ timeout: 5000 }).catch(() => false)) {
        await selanjutnyaButton.scrollIntoViewIfNeeded().catch(() => null);
        await captureGuideStep(page, {
          instruction: 'Klik Selanjutnya menuju Dokumen Persiapan',
          target: selanjutnyaButton,
          expected: 'Step 2 draft paket terbuka.'
        });
        await selanjutnyaButton.click();
        await page.waitForTimeout(2000); // Tunggu transisi ke step selanjutnya (step 2)
        if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
          const legacyStepTwoUrl = new URL(page.url());
          legacyStepTwoUrl.searchParams.set('step', '2');
          legacyStepTwoUrl.searchParams.set('legacy', 'true');
          await page.goto(legacyStepTwoUrl.href, {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          });
        }
      }
      return;
    }
    // Fallback: pindai seluruh tab context jika halaman form dimuat lambat
    for (const p of this.page.context().pages()) {
      const inputInP = p.locator(
        'textarea[name="paket.pkt_nama"], input[name="paket.pkt_nama"], [name*="pkt_nama"]'
      ).first();
      if (await inputInP.isVisible({ timeout: 3000 }).catch(() => false)) {
        this.activePage = p;
        await p.bringToFront().catch(() => null);
        await inputInP.clear().catch(() => null);
        await inputInP.fill(namaPaket);
        await p.waitForTimeout(1000);

        const btn = p.locator('button:has-text("Selanjutnya"), a:has-text("Selanjutnya"), input[value*="Selanjutnya" i]').first();
        if (await btn.isVisible({ timeout: 5000 }).catch(() => false)) {
          await btn.scrollIntoViewIfNeeded().catch(() => null);
          await btn.click();
          await p.waitForTimeout(2000);
          if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(p.url())) {
            const legacyStepTwoUrl = new URL(p.url());
            legacyStepTwoUrl.searchParams.set('step', '2');
            legacyStepTwoUrl.searchParams.set('legacy', 'true');
            await p.goto(legacyStepTwoUrl.href, {
              waitUntil: 'domcontentloaded',
              timeout: 60000,
            });
          }
        }
        return;
      }
    }

    throw new Error(
      `Form nama paket tidak ditemukan. Tab aktif: ${this.page.context().pages().map((candidate) => candidate.url()).join(' | ')}`
    );
  }

  async selectOap() {
    const page = this.getActivePage();
    const checkbox = page.getByRole('checkbox', { name: /OAP|Orang Asli Papua|Pelaku Usaha OAP/i, }).or(page.locator('tr').filter({ hasText: /Khusus Orang Asli Papua|Pelaku Usaha OAP/i })
      .getByRole('checkbox'));
    await checkbox.first().waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (await checkbox.count() !== 1) {
      throw new Error('Kontrol OAP pada form PPK tidak unik. Periksa form sebelum melanjutkan.');
    }
    await checkbox.check();
    if (!await checkbox.isChecked()) throw new Error('Checkbox OAP gagal dicentang.');
    await captureGuideStep(page, {
      instruction: 'Centang Khusus Orang Asli Papua (OAP)',
      target: checkbox,
      expected: 'Paket ditandai khusus Pelaku Usaha OAP.',
    });
  }

  async fillRincianHPS({
    namaBarang, satuan, hargaSatuan, kuantitas
  }) {
    const page = this.getActivePage();
    const rincianHpsLink = page.getByRole('link', { name: 'Rincian HPS' });

    await rincianHpsLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await captureGuideStep(page, {
      instruction: 'Klik Rincian HPS untuk mengisi item dan KBKI',
      target: rincianHpsLink,
      expected: 'Tabel rincian HPS terbuka.'
    });
    await rincianHpsLink.click();

    await page.getByRole('cell').first().click();
    await page.locator('#tbl-rincian').getByRole('textbox').fill(namaBarang);
    await page.getByRole('cell').nth(1).dblclick();
    await page.locator('#tbl-rincian').getByRole('textbox').fill(satuan);
    await page.getByRole('cell', { name: '0,00' }).first().dblclick();
    await page.locator('#tbl-rincian').getByRole('textbox').fill(hargaSatuan);
    await page.getByRole('cell', { name: '1,00' }).first().dblclick();
    await page.locator('#tbl-rincian').getByRole('textbox').fill(kuantitas);
  }

  async fillRincianHPSAndKBKI(items = []) {
    const page = this.getActivePage();
    await page.bringToFront().catch(() => null);

    // 1. Tunggu dan klik link "Rincian HPS"
    const rincianHpsLink = page.getByRole('link', { name: 'Rincian HPS' });
    await rincianHpsLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await rincianHpsLink.click();
    const firstHpsRow = page.locator('#tbl-rincian tbody tr').first();
    const legacyToggle = page.locator('a[href*="/hpsPpk"][href*="legacy=true"]').first();
    await Promise.race([
      firstHpsRow.waitFor({
        state: 'visible',
        timeout: 30000,
      }).catch(() => null),
      legacyToggle.waitFor({
        state: 'visible',
        timeout: 30000,
      }).catch(() => null),
    ]);
    if (!await firstHpsRow.isVisible().catch(() => false)) {
      const legacyUrl = new URL(page.url());
      if (/\/hpsPpk\/?$/.test(legacyUrl.pathname) && legacyUrl.searchParams.get('legacy') !== 'true') {
        legacyUrl.searchParams.set('legacy', 'true');
        await page.goto(legacyUrl.href, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
      } else if (await legacyToggle.isVisible().catch(() => false)) {
        await legacyToggle.click();
        await page.waitForLoadState('domcontentloaded').catch(() => null);
      }
    }
    await firstHpsRow.waitFor({
      state: 'visible',
      timeout: 60000
    });

    // Helper ini selalu commit satu sel dengan Enter. Mengandalkan blur dari
    // sel berikutnya membuat nilai terakhir mudah hilang saat UI lambat.
    const fillCell = async (rowLocator, colIndex, value, required = true) => {
      if (value === undefined || value === null) return;
      const cell = rowLocator.locator('td').nth(colIndex);
      await cell.scrollIntoViewIfNeeded().catch(() => null);
      await cell.dblclick();
      const textbox = page.locator(
        'textarea.handsontableInput:visible, #tbl-rincian textarea:visible, #tbl-rincian input[type="text"]:visible'
      ).last();
      const editorVisible = await textbox.waitFor({
        state: 'visible',
        timeout: 5000
      }).then(() => true).catch(() => false);
      if (!editorVisible) {
        if (required) {
          throw new Error(`Editor HPS kolom ${colIndex} tidak terbuka.`);
        }
        return;
      }
      await textbox.fill(String(value));
      await textbox.press('Enter');
      await cell.waitFor({
        state: 'visible',
        timeout: 5000
      });
    };

    // 2. Loop untuk setiap item baris
    // Kolom index (0-based dari <td>, karena "No" kolom adalah <th>):
    // 0=JenisBarang, 1=Satuan, 2=Vol, 3=Harga/Biaya, 4=Pajak, 5=Total, 6=Keterangan, 7=KunciBaris, 8=KBKI, 9=Aksi
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const row = page.locator('#tbl-rincian tbody tr').nth(i);
      await row.waitFor({
        state: 'visible',
        timeout: 60000
      });

      // Isi Jenis Barang/Jasa (td.nth(0))
      await fillCell(row, 0, item.jenisBarang);
      // Isi Satuan (td.nth(1))
      await fillCell(row, 1, item.satuan);
      // Isi Harga/Biaya (td.nth(3))
      await fillCell(row, 3, item.harga);
      // Isi Keterangan (td.nth(6))
      await fillCell(row, 6, item.keterangan, false);

      // === KLIK TOMBOL KBKI PADA BARIS INI ===
      await row.scrollIntoViewIfNeeded().catch(() => null);
      // Tunggu modal dari iterasi sebelumnya benar-benar tertutup
      await page.locator('.modal.show, .modal[style*="display: block"]').waitFor({
        state: 'hidden',
        timeout: 5000
      }).catch(() => null);
      const existingKbki = row.locator('button[onclick^="deleteIt("]').first();
      if (await existingKbki.isVisible().catch(() => false)) {
        await existingKbki.click();
      }
      const kbkiBtn = row.locator('button:has-text("KBKI"), a:has-text("KBKI")').first();
      await kbkiBtn.waitFor({
        state: 'visible',
        timeout: 12000
      });
      await captureGuideStep(page, {
        instruction: `Klik KBKI pada item ${i + 1}`,
        target: kbkiBtn,
        expected: 'Modal pemilihan KBKI terbuka.'
      });
      await kbkiBtn.click();

      // === MODAL KBKI: Pilih Deskripsi → Cari → Centang → Tambah ===
      const kbkiModal = page.locator('.modal.show, [role="dialog"]:visible')
        .last();
      await kbkiModal.waitFor({
        state: 'visible',
        timeout: 15000
      });
      const bootstrapSelect = kbkiModal.locator('.bootstrap-select')
        .filter({ hasText: /Pilih Deskripsi|Deskripsi/i }).first();
      if (await bootstrapSelect.isVisible().catch(() => false)) {
        const descriptionToggle = bootstrapSelect.locator(
          'button.dropdown-toggle'
        ).first();
        await descriptionToggle.click();

        const liveSearch = bootstrapSelect.locator(
          '.bs-searchbox input, input[type="search"], input[type="text"]'
        ).first();
        await liveSearch.waitFor({
          state: 'visible',
          timeout: 15000,
        });

        const descriptionOption = page.locator(
          '.dropdown-menu.show li:not(.disabled):not(.hidden) a[role="option"], '
          + '.dropdown-menu.show li:not(.disabled):not(.hidden) a, '
          + '.dropdown-menu.show .dropdown-item:not(.disabled)'
        ).filter({ hasText: item.selectText }).first();

        await liveSearch.fill('');
        await liveSearch.pressSequentially(item.query, { delay: 150 });
        const visibleOption = await descriptionOption.waitFor({
          state: 'visible',
          timeout: 20000,
        }).then(() => true).catch(() => false);

        if (visibleOption) {
          await descriptionOption.click();
        } else {
          if (process.env.ENV?.toUpperCase() === 'PREPRODUCTION') {
            throw new Error(`Deskripsi KBKI eksplisit tidak ditemukan: ${item.selectText}`);
          }
          const anyMatchingOption = page.locator(
            '.dropdown-menu.show li:not(.disabled):not(.hidden) a'
          ).filter({ hasNotText: /Pilih Deskripsi|No results|Tidak ada|Mencari|Searching/i }).first();
          await anyMatchingOption.click();
        }
      } else {
        const nativeSelect = kbkiModal.locator('select').first();
        if (await nativeSelect.isVisible().catch(() => false)) {
          await nativeSelect.selectOption({ label: item.selectText }, { force: true }).catch(async () => {
            await nativeSelect.selectOption({ index: 1 }, { force: true });
          });
          await nativeSelect.dispatchEvent('change');
        }
      }
      const cariKbkiButton = kbkiModal.getByRole('button', { name: 'Cari KBKI', });
      await captureGuideStep(page, {
        instruction: 'Klik Cari KBKI',
        target: cariKbkiButton,
        expected: 'Daftar kode KBKI ditampilkan.'
      });
      await cariKbkiButton.click();
      // Respons katalog KBKI kadang membutuhkan lebih dari 10 detik. Tunggu
      // indikator DataTables selesai agar kondisi loading tidak dianggap
      // sebagai hasil pencarian kosong.
      const kbkiProcessing = page.getByText(
        /Sedang Proses|Processing/i
      ).first();
      if (await kbkiProcessing.isVisible({ timeout: 3000 }).catch(() => false)) {
        await kbkiProcessing.waitFor({
          state: 'hidden',
          timeout: 60000
        });
      }

      const radio = kbkiModal.getByRole('radio').first();
      if (!await radio.waitFor({
        state: 'visible',
        timeout: 60000
      }).then(() => true).catch(() => false)) {
        const noData = await page.getByText('Tidak ada data', { exact: true }).isVisible().catch(() => false);
        throw new Error(
          `KBKI tidak ditemukan untuk "${item.selectText}"${noData ? ' (hasil pencarian kosong)' : ''}.`
        );
      }
      await captureGuideStep(page, {
        instruction: `Pilih kode KBKI untuk item ${i + 1}`,
        action: 'Pilih',
        target: radio,
        expected: 'Kode KBKI ditandai.'
      });
      await radio.check();

      await kbkiModal.getByRole('button', { name: 'Tambah' }).click();
      await kbkiModal.waitFor({
        state: 'hidden',
        timeout: 15000
      });

      const savedRowText = (await row.innerText()).replace(/\s+/g, ' ');
      const expectedPrice = Number(item.harga).toLocaleString('id-ID', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      if (!savedRowText.includes(expectedPrice)) {
        throw new Error(
          `Nilai HPS belum ter-commit. Diharapkan ${expectedPrice}, baris aktual: ${savedRowText}`
        );
      }
    }

    // 3. Klik tombol Simpan
    const saveHpsButton = page.getByRole('button', { name: ' Simpan' });
    await captureGuideStep(page, {
      instruction: 'Klik Simpan pada Rincian HPS',
      target: saveHpsButton,
      expected: 'Rincian HPS dan KBKI tersimpan.'
    });
    await saveHpsButton.click();

    const alertNotif = page.locator('#alert');
    await alertNotif.waitFor({
      state: 'visible',
      timeout: 15000
    });

    // Reload adalah validasi server-side: nilai yang hanya tersimpan pada
    // state Handsontable akan hilang dan test harus gagal di bawah ini.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#tbl-rincian tbody tr').first().waitFor({
      state: 'visible',
      timeout: 30000,
    });

    const savedTableText = await page.locator('#tbl-rincian').innerText();
    for (const item of items) {
      const expectedPrice = Number(item.harga).toLocaleString('id-ID', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      if (!savedTableText.includes(expectedPrice)) {
        throw new Error(
          `Nilai HPS ${expectedPrice} tidak ditemukan setelah Simpan.`
        );
      }
    }

    // 4. Klik link Kembali
    await page.getByRole('link', { name: ' Kembali' }).click();
    await page.waitForLoadState('domcontentloaded').catch(() => null);
    if (/\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
      const stepTwoUrl = new URL(page.url());
      if (!usesNewSpseUi()) {
        stepTwoUrl.searchParams.set('step', '2');
        stepTwoUrl.searchParams.set('legacy', 'true');
        await page.goto(stepTwoUrl.href, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
      } else if (stepTwoUrl.searchParams.get('legacy') === 'true') {
        stepTwoUrl.searchParams.delete('legacy');
        stepTwoUrl.searchParams.set('step', '2');
        await page.goto(stepTwoUrl.href, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
      }
    }
    return {
      expectedTotal: items.reduce(
        (total, item) => total + Number(item.harga),
        0
      ),
      itemCount: items.length,
      persistedAfterReload: true,
      persistedTableText: savedTableText.replace(/\s+/g, ' ').trim(),
      verifiedAt: new Date().toISOString(),
    };
  }

  async uploadModalDokumen(linkName, absPath, submitAction) {
    const page = this.getActivePage();
    const namedLink = page.getByRole('link', { name: linkName });
    // Nested legacy table rows also contain other document categories. Prefer
    // the actual named link before considering a leaf-row fallback.
    const documentLink = await namedLink.count()
      ? namedLink.first()
      : page.locator('tr').filter({ hasText: linkName })
        .filter({ hasNot: page.locator('tr') }).locator('a').first();
    const partialUrl = await documentLink.getAttribute('href');
    const packageId = partialUrl?.match(/dokumennontender\/([^/]+)\//)?.[1];
    if (!packageId) {
      throw new Error(`ID paket tidak ditemukan dari link dokumen: ${partialUrl}`);
    }

    const fileName = path.basename(absPath);
    const documentUrl = new URL(partialUrl, page.url());
    if (!usesNewSpseUi()) documentUrl.searchParams.set('legacy', 'true');
    const partialResponse = await page.request.get(documentUrl.href);
    const currentDocuments = await partialResponse.text();
    if (partialResponse.ok() && (currentDocuments.includes(fileName)
      || await documentLink.locator('.fa-check, .fa-check-circle').count() > 0)) {
      if (process.env.SPSE_VALIDATE_UPLOAD_DOWNLOADS === 'true') {
        await this.verifyPreparationDownload(documentUrl.href, absPath, String(linkName));
      }
      return;
    }

    await this.uploadSignedFile({
      page,
      packageId,
      absPath,
      saveUrl: `${new URL(page.url()).origin}/spse/dokumennontender/${packageId}/${submitAction}`,
      authorize: true,
    });
    if (process.env.SPSE_VALIDATE_UPLOAD_DOWNLOADS === 'true') {
      await this.verifyPreparationDownload(documentUrl.href, absPath, String(linkName));
    }
  }

  async verifyPreparationDownload(documentUrl, filePath, label, {
    scopeSelector, rowLabel, allowMultiple = false
  } = {}) {
    const page = this.getActivePage();
    const response = await page.request.get(documentUrl);
    if (!response.ok()) throw new Error(`Daftar file ${label} tidak bisa dibaca: HTTP ${response.status()}.`);
    const html = await response.text();
    const links = await page.evaluate(({
      markup, selector, labelText
    }) => {
      const doc = new DOMParser().parseFromString(markup, 'text/html');
      const scope = labelText
        ? [...doc.querySelectorAll('tr')].find(row => row.cells[0]?.textContent.trim().startsWith(labelText))
        : selector ? doc.querySelector(selector) : doc;
      if (!scope) throw new Error('Scope dokumen download tidak ditemukan.');
      return [...scope.querySelectorAll('a[href]')].map(a => ({
        text: a.textContent.trim(),
        href: a.getAttribute('href')
      }))
        .filter(a => /\/spse\/(?:dl|dlsec)\//.test(a.href));
    }, {
      markup: html,
      selector: scopeSelector,
      labelText: rowLabel
    });
    const uniqueLinks = [...new Map(links.map(link => [link.href, link])).values()];
    const exact = uniqueLinks.filter(link => link.text.includes(path.basename(filePath)));
    const matches = exact.length ? exact : uniqueLinks;
    if (!matches.length || (matches.length > 1 && !allowMultiple)) throw new Error(`Tautan download ${label} harus unik, ditemukan ${matches.length}.`);
    await captureGuideStep(page, {
      instruction: `Validasi download file upload ${path.basename(filePath)}`,
      action: 'Download',
      expected: 'HTTP 200 serta ukuran dan SHA-256 sama dengan file asli.',
    });
    let result;
    for (const match of matches) {
      result = await verifyUploadDownload({
        request: page.request,
        url: new URL(match.href, documentUrl).href,
        filePath,
        label
      });
    }
    await captureGuideStep(page, {
      instruction: `Download dan hash file ${path.basename(filePath)} terverifikasi`,
      action: 'Verifikasi',
      expected: `HTTP 200; ${result.actualSize} bytes; SHA-256 identik.`,
    });
    return result;
  }

  async uploadSignedFile({
    page,
    packageId,
    absPath,
    saveUrl,
    authorize = false,
    authorizationPath = 'otorisasiDataPaketPlUpload',
    extraForm = {},
    prepareOnly = false,
  }) {
    const query = new URLSearchParams({
      'input[uploadSignedUrlReq][0][contentType]': 'application/pdf',
      'input[uploadSignedUrlReq][0][identifier]': '',
      'input[uploadSignedUrlReq][0][fileName]': path.basename(absPath),
      'input[uploadSignedUrlReq][0][isPublic]': 'false',
      isArchieve: 'true',
    });
    const baseUrl = new URL(page.url()).origin + '/spse';
    let signedResponse = null;
    let signedBody = null;
    let signedRaw = '';
    let signedData = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      signedResponse = await page.request.get(
        `${baseUrl}/getSignedUrl?${query}`
      );
      signedRaw = await signedResponse.text().catch(() => '');
      try {
        signedBody = signedRaw ? JSON.parse(signedRaw) : null;
      } catch {
        signedBody = null;
      }
      signedData = signedBody?.result?.data;
      if (signedResponse.ok() && signedData?.signedUrl && signedData?.fileId) {
        break;
      }
      const isTransient = signedResponse.status() >= 500
        || (signedResponse.status() === 400 && /Kesalahan saat meminta signed url/i.test(signedRaw));
      if (!isTransient || attempt === 3) {
        break;
      }
      await page.waitForTimeout(1500 * attempt);
    }
    if (!signedResponse?.ok() || !signedData?.signedUrl || !signedData?.fileId) {
      const detail = signedBody ? JSON.stringify(signedBody) : (signedRaw.trim().slice(0, 300) || '(kosong)');
      throw new Error(
        `Gagal meminta signed URL (${signedResponse?.status()}): ${detail}`
      );
    }

    if (authorize) {
      const authorization = await page.request.get(
        `${baseUrl}/${authorizationPath}`,
        { params: { id: packageId } }
      );
      if (!authorization.ok()) {
        throw new Error(`Otorisasi upload ditolak (${authorization.status()}).`);
      }
    }

    const storageUpload = await page.request.put(signedData.signedUrl, {
      data: fs.readFileSync(absPath),
      headers: { 'Content-Type': 'application/pdf' },
    });
    if (!storageUpload.ok()) {
      throw new Error(`Upload ke storage gagal (${storageUpload.status()}).`);
    }

    let uploadReady = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const statusResponse = await page.request.post(
        `${baseUrl}/uploadCheckStatus`,
        { form: { input: signedData.fileId } }
      );
      const statusBody = await statusResponse.json().catch(() => null);
      const status = statusBody?.data?.status;
      if (statusBody?.errors || status === 'UPLOAD_FAILED') {
        throw new Error(`Validasi upload gagal: ${JSON.stringify(statusBody)}`);
      }
      if (statusBody?.data == null || status === 'UPLOAD_SUCCESS') {
        uploadReady = true;
        break;
      }
      await page.waitForTimeout(1500);
    }
    if (!uploadReady) {
      throw new Error(
        `Status upload ${path.basename(absPath)} tidak selesai setelah 10 kali polling.`
      );
    }

    if (prepareOnly) {
      return {
        fileId: signedData.fileId,
        path: signedBody.path || ''
      };
    }

    const saveResponse = await page.request.post(
      saveUrl,
      {
        form: {
          id: packageId,
          path: signedBody.path || '',
          fileId: signedData.fileId,
          ...extraForm,
        },
      }
    );
    const saveBody = await saveResponse.json().catch(async () => ({ raw: (await saveResponse.text()).slice(0, 1000) }));
    if (!saveResponse.ok() || saveBody?.success !== true) {
      throw new Error(
        `Metadata ${path.basename(absPath)} gagal disimpan (${saveResponse.status()}): ${JSON.stringify(saveBody)}`
      );
    }
  }

  async uploadDokumenLampiran(filePath) {
    const page = this.getActivePage();
    await page.bringToFront().catch(() => null);

    const absPath = filePath;
    if (!absPath || !fs.existsSync(absPath)) {
      throw new Error(`File upload SPSE tidak ditemukan: ${absPath}`);
    }

    const packageId = page.url().match(/paketnontender\/([^/?]+)/)?.[1] || 'draft';
    const categoryUploadPath = (suffix) => {
      if (usesNewSpseUi()) return absPath;
      const target = path.join('/tmp', `spse-${packageId}-${suffix}.pdf`);
      if (!fs.existsSync(target)) fs.copyFileSync(absPath, target);
      return target;
    };

    // Upload Kerangka Acuan Kerja (KAK) / Spesifikasi
    const kakLink = page.getByRole('link', { name: /Kerangka Acuan Kerja \(KAK\)\// })
      .or(page.locator('tr').filter({ hasText: /Kerangka Acuan Kerja \(KAK\)\// }).locator('a').first())
      .first();
    if (await kakLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      await this.uploadModalDokumen(
        /Kerangka Acuan Kerja \(KAK\)\//,
        categoryUploadPath('kak'),
        'spekPpkSubmit'
      );
    }

    // Upload Rancangan Kontrak
    const kontrakLink = page.getByRole('link', { name: /Rancangan Kontrak/ })
      .or(page.locator('tr').filter({ hasText: /Rancangan Kontrak/ }).locator('a').first())
      .first();
    if (await kontrakLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      await this.uploadModalDokumen(
        /Rancangan Kontrak/,
        categoryUploadPath('kontrak'),
        'uploadSskkSubmit'
      );
    }

    // Upload Uraian Singkat Pekerjaan
    const uraianLink = page.getByRole('link', { name: /Uraian Singkat Pekerjaan/ })
      .or(page.locator('tr').filter({ hasText: /Uraian Singkat Pekerjaan/ }).locator('a').first())
      .first();
    if (await uraianLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      await this.uploadModalDokumen(
        /Uraian Singkat Pekerjaan/,
        categoryUploadPath('uraian'),
        'uploadUraianSubmit'
      );
    }

    // New UI membutuhkan reload untuk menyegarkan status React. Pada legacy,
    // reload step-2 dapat meninggalkan shell spinner; upload modal sudah
    // menerima response server sehingga lanjutkan dari DOM yang sama.
    if (usesNewSpseUi()) {
      await page.reload({ waitUntil: 'domcontentloaded' });
    } else if (/\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
      // Upload API is independent from the rendered form. Re-open the
      // canonical legacy step so a transient spinner cannot hide the submit
      // control needed to persist the step transition.
      const legacyStepTwoUrl = new URL(page.url());
      legacyStepTwoUrl.searchParams.set('step', '2');
      legacyStepTwoUrl.searchParams.set('legacy', 'true');
      await page.goto(legacyStepTwoUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }

    const incompleteWarning = page.getByText(
      'Harap melengkapi Dokumen Persiapan Pengadaan!',
      { exact: true }
    );
    if (usesNewSpseUi()
      && await incompleteWarning.isVisible({ timeout: 2000 }).catch(() => false)) {
      throw new Error(
        'Upload dokumen belum tersimpan: SPSE masih menandai Dokumen Persiapan Pengadaan sebagai belum lengkap.'
      );
    }

    // Klik Selanjutnya menuju Step 3
    // Coba berbagai variasi nama tombol Selanjutnya
    const selanjutnyaBtn = page.locator('button:has-text("Selanjutnya"), a:has-text("Selanjutnya")').first();
    await selanjutnyaBtn.waitFor({
      state: 'visible',
      timeout: 20000
    });
    await selanjutnyaBtn.scrollIntoViewIfNeeded().catch(() => null);
    await selanjutnyaBtn.click();
    await page.waitForTimeout(3000);
    if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
      const legacyStepThreeUrl = new URL(page.url());
      legacyStepThreeUrl.searchParams.set('step', '3');
      legacyStepThreeUrl.searchParams.set('legacy', 'true');
      await page.goto(legacyStepThreeUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }
  }

  async uploadDataDukungHps(packageId, filePath, { returnToStep3 = true, } = {}) {
    const page = this.getActivePage();
    const absPath = filePath;
    if (!absPath || !fs.existsSync(absPath)) {
      throw new Error(`File Data Dukung HPS tidak ditemukan: ${absPath}`);
    }
    if (!/^[A-Z0-9]+$/i.test(packageId || '')) {
      throw new Error(`ID paket Data Dukung HPS tidak valid: ${packageId}`);
    }

    const origin = new URL(page.url()).origin;
    const supportingHpsUrl = `${origin}/spse/dokumennontender/${packageId}/surveyhargappk`;
    await page.goto(supportingHpsUrl, { waitUntil: 'domcontentloaded', });
    const instruction = page.getByText(/Petunjuk upload dokumen Data Dukung HPS/i);
    await instruction.waitFor({
      state: 'visible',
      timeout: 30000,
    });

    const fileName = path.basename(absPath);
    const persistedFile = page.locator('#files tbody tr').filter({ hasText: fileName, });
    if (!await persistedFile.isVisible().catch(() => false)) {
      // Route ini dikirim sebagai fragment modal. Jika dibuka mandiri, bundle
      // Blueimp-nya kehilangan dependency induk. Gunakan kontrak signed-upload
      // yang sama dengan uploadFlow() dan tetap lewati otorisasi backend.
      await this.uploadSignedFile({
        page,
        packageId,
        absPath,
        // Endpoint legacy aplikasi memang memakai ejaan "Sumbit". Jangan
        // dinormalisasi menjadi "Submit" karena route tersebut menghasilkan
        // HTTP 404 pada SPSE staging-2.
        saveUrl: `${origin}/spse/dokumennontender/${packageId}/surveyPpkSumbit`,
        authorize: true,
      });
    }

    await page.reload({ waitUntil: 'domcontentloaded', });
    await page.locator('#files tbody tr').filter({ hasText: fileName, }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    if (returnToStep3) {
      await page.goto(
        `${origin}/spse/paketnontender/${packageId}/edit?step=3`,
        { waitUntil: 'domcontentloaded', }
      );
    }
    return {
      fileName,
      supportingHpsUrl,
    };
  }

  async selectPejabatAndSubmit(filePath, {
    ukpbjOrganization = process.env.SPSE_UKPBJ_ORGANIZATION?.trim()
      || 'KOTA CIREBON',
    procurementOfficerName = null,
    ukpbjName = process.env.SPSE_UKPBJ_DISPLAY_NAME?.trim() || null,
  } = {}) {
    let page = this.getActivePage();
    const contextPages = this.page.context().pages()
      .filter((candidate) => !candidate.isClosed())
      .reverse();
    for (const candidate of contextPages) {
      const hasStep3Controls = await candidate.locator(
        '#pilihPenanggungJawab, a[href*="/pilihpp"], a[href*="/pilihukpbj"], #kirimEmailPp, #kirimEmailPokja'
      ).count() > 0;
      if (hasStep3Controls) {
        page = candidate;
        this.activePage = candidate;
        break;
      }
    }
    await page.bringToFront().catch(() => null);

    const absPath = filePath;
    if (!absPath || !fs.existsSync(absPath)) {
      throw new Error(`File upload SPSE tidak ditemukan: ${absPath}`);
    }

    // 1. Pilih penanggung jawab. Penunjukan Langsung dapat meminta Kepala
    // UKPBJ melalui dropdown, sedangkan Pengadaan Langsung langsung meminta
    // Pejabat Pengadaan tanpa menampilkan dropdown tersebut.
    const responsibilitySelect = page.locator('#pilihPenanggungJawab');
    const usesResponsibilitySelect = await responsibilitySelect.isVisible(
      { timeout: 3000 }
    ).catch(() => false);
    const assignToPp = process.env.SPSE_ASSIGN_TO_PP === 'true'
      || process.env.SPSE_OAP_PP_E2E === 'true';
    let assignedRole = usesResponsibilitySelect && !assignToPp
      ? 'Kepala UKPBJ'
      : 'Pejabat Pengadaan';

    if (usesResponsibilitySelect) {
      const targetOption = assignToPp ? 'pp' : 'ukpbj';
      const currentResponsibility = await responsibilitySelect.inputValue()
        .catch(() => '');
      if (currentResponsibility !== targetOption) {
        await responsibilitySelect.selectOption(targetOption);
        await responsibilitySelect.dispatchEvent('change');
      }
    }

    const pilihPejabatLink = assignedRole === 'Kepala UKPBJ'
      ? page.locator('a[href*="/pilihukpbj"]:visible').first()
      : page.locator('a[href*="/pilihpp"]:visible').first();
    const chooserIsVisible = await pilihPejabatLink.waitFor({
      state: 'visible',
      timeout: 15000
    }).then(() => true).catch(() => false);
    if (chooserIsVisible) {
      const selectionUrl = await pilihPejabatLink.getAttribute('href');
      const expectedRole = selectionUrl?.includes('/pilihpp')
        ? 'Pejabat Pengadaan'
        : 'Kepala UKPBJ';
      assignedRole = expectedRole;

      if (!selectionUrl) {
        throw new Error(`URL pemilihan ${expectedRole} tidak tersedia.`);
      }

      // Navigasi klik kadang berhenti pada halaman kosong meskipun href sudah
      // tersedia. Buka URL yang diberikan server secara langsung agar daftar
      // pejabat dimuat deterministik dalam tab yang sama.
      const absoluteSelectionUrl = new URL(
        selectionUrl,
        page.url()
      ).toString();
      await page.goto(absoluteSelectionUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000
      });

      const chooseLinks = page.getByRole('link', {
        name: 'Pilih',
        exact: true
      });
      // Legacy chooser rows arrive after DOMContentLoaded.
      await chooseLinks.first().waitFor({
        state: 'visible',
        timeout: 60000
      });
      let preferredUkpbjRows = page.getByRole('row').filter({
        has: page.getByRole('cell', {
          name: new RegExp(`^${ukpbjOrganization.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
          exact: true,
        }),
      });
      if (ukpbjName) preferredUkpbjRows = preferredUkpbjRows.filter({
        has: page.getByRole('cell', {
          name: ukpbjName,
          exact: true
        })
      });
      const preferredUkpbjLink = preferredUkpbjRows.getByRole('link', {
        name: 'Pilih',
        exact: true
      });
      const ppLinks = procurementOfficerName
        ? page.getByRole('row').filter({
          has: page.getByRole('cell', {
            name: procurementOfficerName,
            exact: true
          })
        }).getByRole('link', {
          name: 'Pilih',
          exact: true
        })
        : chooseLinks;
      const pilihBtn = expectedRole === 'Pejabat Pengadaan'
        ? ppLinks
        : expectedRole === 'Kepala UKPBJ'
        && await preferredUkpbjLink.count() === 1
          ? preferredUkpbjLink
          : chooseLinks;
      const chooseCount = await pilihBtn.count();
      if (chooseCount !== 1) {
        throw new Error(
          `${expectedRole} "${procurementOfficerName || ukpbjOrganization}" tidak `
          + `dapat dipilih secara unik; ditemukan ${chooseCount} kandidat.`
        );
      }
      await pilihBtn.waitFor({
        state: 'visible',
        timeout: 60000
      });
      await pilihBtn.click();
      await page.waitForURL(/\/edit\?step=3/, { timeout: 30000 });

      // The legacy chooser redirects back to the shared edit URL without
      // preserving the explicit legacy query flag. That route can leave the
      // page on the transition spinner, so reopen the canonical legacy step
      // before reading the selected responsibility or sending the package.
      if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
        const legacyStepThreeUrl = new URL(page.url());
        legacyStepThreeUrl.searchParams.set('step', '3');
        legacyStepThreeUrl.searchParams.set('legacy', 'true');
        await page.goto(legacyStepThreeUrl.href, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        await page.locator('#pilihPenanggungJawab, #kirimEmailPp, #kirimEmailPokja')
          .first()
          .waitFor({
            state: 'visible',
            timeout: 30000,
          });
      }

      const initialChooser = page.getByRole(
        'link',
        { name: new RegExp(`^Pilih ${expectedRole}$`, 'i') }
      );
      if (await initialChooser.isVisible(
        { timeout: 3000 }
      ).catch(() => false)) {
        throw new Error(`${expectedRole} belum berhasil dipilih.`);
      }
    } else {
      const emailControl = page.locator(
        '#kirimEmailPp, #kirimEmailPokja'
      ).first();
      if (!await emailControl.isVisible({ timeout: 3000 }).catch(() => false)) {
        const pageDiagnostics = await Promise.all(
          this.page.context().pages().map(async (candidate) => ({
            url: candidate.url(),
            title: await candidate.title().catch(() => ''),
            step3ControlCount: await candidate.locator(
              '#pilihPenanggungJawab, a[href*="/pilihpp"], a[href*="/pilihukpbj"], #kirimEmailPp, #kirimEmailPokja'
            ).count().catch(() => -1),
            selectionLinks: await candidate.locator('a').evaluateAll(
              (links) => links.map((link) => ({
                text: link.textContent?.replace(/\s+/g, ' ').trim(),
                href: link.getAttribute('href')
              })).filter((link) =>
                /pilih|ukpbj|pejabat/i.test(
                  `${link.text || ''} ${link.href || ''}`
                )
              )
            ).catch(() => [])
          }))
        );
        throw new Error(
          `Kontrol pemilihan Kepala UKPBJ/Pejabat Pengadaan tidak ditemukan pada Step 3. Diagnostik tab: ${JSON.stringify(pageDiagnostics)}`
        );
      }
    }

    if (assignedRole === 'Pejabat Pengadaan' && procurementOfficerName) {
      await page.getByText(procurementOfficerName, { exact: true }).waitFor({
        state: 'visible',
        timeout: 15000
      });
    }

    if (usesResponsibilitySelect) {
      const selectedResponsibility = await page.locator(
        '#pilihPenanggungJawab option:checked'
      ).textContent();
      const expectedText = assignToPp ? /Pejabat Pengadaan/i : /Kepala UKPBJ/i;
      if (!expectedText.test(selectedResponsibility || '')) {
        throw new Error(
          `${assignedRole} belum terpilih. Penanggung jawab aktual: "${selectedResponsibility}".`
        );
      }
    }

    // 2. Upload Nota Dinas PPK dengan signed-upload langsung. Endpoint ini
    // memakai step=1 untuk lampiran dari PPK dan tidak membutuhkan ACL call.
    const packageId = page.url().match(/paketnontender\/([^/?]+)/)?.[1];
    if (!packageId) {
      throw new Error(`ID paket Step 3 tidak ditemukan dari URL: ${page.url()}`);
    }
    const existingAttachment = page.locator('#files').getByText(
      path.basename(absPath),
      { exact: false }
    );
    if (!await existingAttachment.isVisible().catch(() => false)) {
      await this.uploadSignedFile({
        page,
        packageId,
        absPath,
        saveUrl: `${new URL(page.url()).origin}/spse/paketnontender/${packageId}/uploadAttachment`,
        extraForm: { step: 1 },
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
    }

    if (process.env.SPSE_VALIDATE_UPLOAD_DOWNLOADS === 'true') {
      await this.verifyPreparationDownload(page.url(), absPath, 'Nota Dinas PPK', {
        rowLabel: 'Nota Dinas PPK',
        allowMultiple: true
      });
    }

    // 3. Klik Kirim Email
    const kirimEmailBtn = page.locator(
      '#kirimEmailPp:visible, #kirimEmailPokja:visible, button:has-text("Kirim Email"):visible'
    ).first();
    const emailAlreadySent = page.getByText('Sudah dikirim', { exact: false }).first();
    if (!await emailAlreadySent.isVisible().catch(() => false)) {
      await kirimEmailBtn.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await kirimEmailBtn.waitFor({
        state: 'visible',
        timeout: 60000
      });
      await page.waitForFunction(
        () => {
          const button = document.querySelector(
            '#kirimEmailPp, #kirimEmailPokja'
          );
          return button && !button.disabled;
        },
        null,
        { timeout: 60000 }
      );
      await captureGuideStep(page, {
        instruction: `Klik Kirim Email kepada ${assignedRole}`,
        target: kirimEmailBtn,
        expected: 'Status email berubah menjadi Sudah dikirim.'
      });
      await kirimEmailBtn.click();

      const confirmBtn = page.locator(
        '.bootstrap-dialog-footer-buttons button:has-text("OK"), .bootstrap-dialog-footer-buttons button:has-text("Ya"), .modal-dialog button:has-text("OK")'
      ).last();
      await confirmBtn.waitFor({
        state: 'visible',
        timeout: 10000
      });
      await confirmBtn.click();
      await emailAlreadySent.waitFor({
        state: 'visible',
        timeout: 30000
      });
    }

    // 4. Klik Simpan dan Membuat Paket
    const simpanBuatPaketBtn = page.locator('#simpan');
    await simpanBuatPaketBtn.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await simpanBuatPaketBtn.scrollIntoViewIfNeeded();
    await captureGuideStep(page, {
      instruction: `Klik Simpan untuk membuat paket dan meneruskan ke ${assignedRole}`,
      target: simpanBuatPaketBtn,
      expected: 'Data paket tersimpan dan manifest Flow 1 dibuat.'
    });
    const saveResponsePromise = page.waitForResponse(response => (
      response.request().method() === 'POST'
      && /\/simpanpartthree(?:\?|$)/.test(new URL(response.url()).pathname)
    ), { timeout: 30000, });
    await simpanBuatPaketBtn.click();
    const saveResponse = await saveResponsePromise;
    if (saveResponse.status() < 200 || saveResponse.status() >= 400) {
      throw new Error(
        `Simpan paket Step 3 gagal dengan HTTP ${saveResponse.status()}.`
      );
    }
    await page.waitForLoadState('domcontentloaded');
    if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
      // The legacy POST redirects to the shared route without the legacy
      // query. Reopen the server-rendered legacy step while the success flash
      // is still present so the mutation can be asserted deterministically.
      const legacySavedUrl = new URL(page.url());
      legacySavedUrl.searchParams.set('step', '3');
      legacySavedUrl.searchParams.set('legacy', 'true');
      await page.goto(legacySavedUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }
    const successFlash = page.getByText(
      'Data paket telah tersimpan', { exact: true }
    );
    if (!await successFlash.isVisible({ timeout: 5000 }).catch(() => false)) {
      // Legacy SPSE consumes the one-time flash during the canonical redirect.
      // A successful POST plus persisted assignee and sent-email state is the
      // server-backed equivalent and survives reload.
      await emailAlreadySent.waitFor({
        state: 'visible',
        timeout: 30000
      });
      if (assignedRole === 'Pejabat Pengadaan' && procurementOfficerName) {
        await page.getByText(procurementOfficerName, { exact: true }).waitFor({
          state: 'visible',
          timeout: 30000,
        });
      }
    }
    return {
      packageId,
      packageUrl: page.url(),
      assignedRole,
      assignedOfficer: assignedRole === 'Pejabat Pengadaan'
        ? procurementOfficerName : null,
      assignedOrganization: assignedRole === 'Kepala UKPBJ'
        ? ukpbjOrganization
        : null,
      status: assignedRole === 'Kepala UKPBJ'
        ? 'SENT_TO_UKPBJ'
        : 'SENT_TO_PROCUREMENT_OFFICER'
    };
  }
}

instrumentStepEvidence(FormPaketPage, {
  'fillNamaPaket': 'Nama paket tersimpan',
  'fillRincianHPSAndKBKI': 'Nilai HPS dan KBKI tersimpan setelah reload',
  'uploadDokumenLampiran': 'Dokumen persiapan lengkap',
  'selectPejabatAndSubmit': 'Paket terkirim ke penanggung jawab yang sesuai'
});
