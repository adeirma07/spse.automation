import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import path from 'node:path';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { setUploadFileWithoutManualDialog } from '../../utils/upload-file-input.js';
import {
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../../utils/mutation-evidence.js';

const paymentMethods = new Set(['Termin', 'Bulanan', 'Sekaligus']);

function absoluteUrl(page, href) {
  return new URL(href, page.url()).href;
}

export class SskkPage {
  constructor(page) {
    this.page = page;
  }

  async open(manifest) {
    if (!manifest?.procurementPackageId || !manifest?.flow10SppbjId) {
      throw new Error('Manifest e-Kontrak harus memiliki procurementPackageId dan flow10SppbjId.');
    }
    this.procurementPackageId = manifest.procurementPackageId.trim();
    this.sppbjId = manifest.flow10SppbjId.trim();
    this.listUrl = absoluteUrl(
      this.page,
      `/spse/sppbj-pl/listsppbjpl?plId=${this.procurementPackageId}`
    );
    await this.page.goto(this.listUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 90000
    });
    const sskkLink = this.page.locator(
      `a[href*="/spse/sskk-pl/pilihcarapembayaran"][href*="${this.sppbjId}"]`
    ).first();
    await sskkLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const href = await sskkLink.getAttribute('href');
    const route = new URL(href, this.listUrl);
    if (route.searchParams.get('id') !== this.sppbjId) {
      throw new Error('Tautan SSKK mengarah ke SPPBJ yang berbeda.');
    }
    this.sskkUrl = route.href;
    // Tautan SSKK adalah dialog fragment. Klik dari tabel menjaga bundle
    // jQuery/Blueimp pada halaman induk; navigasi langsung hanya menghasilkan
    // fragment HTML tanpa handler upload. AJAX fragment dapat membutuhkan
    // beberapa detik, jadi tunggu modal yang benar-benar terlihat sebelum
    // melakukan fallback atau memilih file.
    await this.page.waitForTimeout(2000);
    const modalInput = this.page.locator('.modal:visible #fileupload').last();
    await sskkLink.click({ noWaitAfter: true });
    const modalOpened = await modalInput.waitFor({
      state: 'visible',
      timeout: 30000,
    }).then(() => true).catch(() => false);
    if (!modalOpened) {
      // Bila handler tidak terpasang pada klik pertama, muat ulang tabel dan
      // trigger handler jQuery secara langsung setelah bundle siap.
      await this.page.goto(this.listUrl, { waitUntil: 'domcontentloaded' });
      await this.page.waitForFunction(
        () => Boolean(window.jQuery?.fn?.fileupload),
        { timeout: 30000 }
      );
      const retryLink = this.page.locator(
        `a[href*="/spse/sskk-pl/pilihcarapembayaran"][href*="${this.sppbjId}"]`
      ).first();
      await retryLink.evaluate((element) => {
        window.jQuery(element).trigger('click');
      });
      await modalInput.waitFor({
        state: 'visible',
        timeout: 30000,
      });
    }
    return this.sskkUrl;
  }

  async inspect() {
    const documentLinks = this.page.locator('#files a').filter({ hasText: /\.pdf$/i });
    const documentItems = [];
    for (let index = 0; index < await documentLinks.count(); index += 1) {
      const link = documentLinks.nth(index);
      documentItems.push({
        name: normalizeUiText(await link.innerText()),
        href: await link.getAttribute('href'),
      });
    }
    const paymentSelect = this.page.locator('#asd');
    const paymentMethod = await paymentSelect.inputValue().catch(() => '');
    const form = this.page.locator('form').filter({ has: paymentSelect }).first();
    const sskkDocuments = await this.page.locator('#files tbody tr').evaluateAll((rows) => rows.map((row) => {
      const link = row.querySelector('a');
      return {
        name: (link?.textContent || row.textContent || '').replace(/\s+/g, ' ').trim(),
        href: link?.getAttribute('href') || null,
        text: (row.textContent || '').replace(/\s+/g, ' ').trim(),
      };
    }));
    return {
      url: this.page.url(),
      httpStatus: null,
      documentName: documentItems[0]?.name || null,
      documentHref: documentItems[0]?.href
        ? absoluteUrl(this.page, documentItems[0].href)
        : null,
      documents: documentItems.map((item) => ({
        ...item,
        href: item.href ? absoluteUrl(this.page, item.href) : null,
      })),
      sskkDocuments: sskkDocuments.map((item) => ({
        ...item,
        href: item.href ? absoluteUrl(this.page, item.href) : null,
      })),
      paymentMethod: paymentMethod || null,
      installments: await this.page.locator('input[name="jumlah_termin"]').inputValue().catch(() => ''),
      months: await this.page.locator('input[name="jumlah_bulan"]').inputValue().catch(() => ''),
      formAction: await form.getAttribute('action').catch(() => null),
      formMethod: await form.getAttribute('method').catch(() => null),
      hasUploadInput: await this.page.locator('#fileupload').count() === 1,
      hasSaveButton: await this.page.locator('#simpan').count() === 1,
    };
  }

  async uploadDocument(filePath) {
    const resolved = path.resolve(filePath);
    const responsePromise = this.page.waitForResponse((response) => (
      ['POST', 'PUT', 'PATCH'].includes(response.request().method())
      && new URL(response.url()).origin === new URL(this.page.url()).origin
      && /\/spse\/sskk-pl\/uploadSskkSubmit$/i.test(new URL(response.url()).pathname)
    ), { timeout: 30000 }).catch(() => null);
    const input = this.page.locator('#fileupload').last();
    // Initialize delegated upload handlers while intercepting the native picker.
    await setUploadFileWithoutManualDialog(this.page, input, resolved);
    const response = await responsePromise;
    if (response) assertSuccessfulMutationResponse(response, 'Upload dokumen SSKK/SUSPK');
    const fileName = path.basename(resolved);
    // uploadFlow-v5 menambahkan baris tabel di callback yang dijadwalkan
    // setelah polling status. Tunggu baris dokumen, bukan delay tetap, agar
    // assertion tidak balapan dengan callback UI.
    const uploadedRow = this.page.locator('#files tbody tr').filter({ hasText: fileName }).first();
    await uploadedRow.waitFor({
      state: 'visible',
      timeout: 30000,
    }).catch(() => null);
    const persisted = await this.inspect();
    const uploaded = persisted.sskkDocuments.some(({ name }) => name === fileName);
    if (!uploaded) {
      throw new Error(`Dokumen SSKK ${fileName} belum terlihat setelah upload.`);
    }
    return {
      filePath: resolved,
      fileName,
      selected: true,
      response: buildHttpMutationEvidence(response),
      persisted,
      uploaded,
    };
  }

  async savePayment({
    method = process.env.SPSE_EKONTRAK_PAYMENT_METHOD || 'Sekaligus', installments, months
  } = {}) {
    if (!paymentMethods.has(method)) {
      throw new Error(`Cara pembayaran tidak didukung: ${method}`);
    }
    const select = this.page.locator('#asd');
    await captureGuideStep(this.page, {
      instruction: `Pilih cara pembayaran e-Kontrak: ${method}`,
      target: select,
      expected: `Cara pembayaran ${method} terlihat sebelum disimpan.`,
    });
    await select.selectOption({ label: method });
    if (method === 'Termin') {
      if (!installments) throw new Error('Jumlah termin wajib diisi untuk cara pembayaran Termin.');
      await this.page.locator('input[name="jumlah_termin"]').fill(String(installments));
    }
    if (method === 'Bulanan') {
      if (!months) throw new Error('Jumlah bulan wajib diisi untuk cara pembayaran Bulanan.');
      await this.page.locator('input[name="jumlah_bulan"]').fill(String(months));
    }
    const saveButton = this.page.locator('#simpan');
    const responsePromise = this.page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/spse/sskk-pl/simpancarapembayaran'
      && response.request().method() === 'POST'
    ), { timeout: 30000 }).catch(() => null);
    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan pada formulir SSKK/SUSPK',
      target: saveButton,
      expected: 'Cara pembayaran SSKK tersimpan pada e-Kontrak.',
    });
    await saveButton.click();
    const response = await responsePromise;
    const submitStatus = assertSuccessfulMutationResponse(response, 'Penyimpanan cara pembayaran SSKK');
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    // Submit form mengembalikan redirect ke daftar e-Kontrak sehingga form
    // modal tidak lagi berada di DOM. Buka ulang dialog SSKK sebelum membaca
    // nilai persisted agar verifikasi berasal dari UI server, bukan state
    // select yang masih tersisa di browser.
    await this.open({
      procurementPackageId: this.procurementPackageId,
      flow10SppbjId: this.sppbjId,
    });
    const persisted = await this.inspect();
    if (persisted.paymentMethod !== method) {
      throw new Error(`Cara pembayaran belum tersimpan. Diharapkan ${method}, ditemukan ${persisted.paymentMethod || '-'}.`);
    }
    return {
      url: this.page.url(),
      method,
      submitStatus,
      response: buildHttpMutationEvidence(response),
      bodyText,
      persisted,
      saved: true,
    };
  }

  async inspectList() {
    await this.page.goto(this.listUrl, { waitUntil: 'domcontentloaded' });
    const row = this.page.locator('tr').filter({ has: this.page.locator(`a[href*="${this.sppbjId}"]`), }).first();
    const controls = {};
    for (const key of ['Kontrak', 'SSKK/SUSPK', 'SPP', 'Pembayaran', 'Penilaian']) {
      const control = row.getByRole('link', {
        name: key,
        exact: true
      }).first();
      if (await control.count() === 0) continue;
      controls[key] = await control.evaluate((element) => ({
        text: (element.textContent || '').replace(/\\s+/g, ' ').trim(),
        href: element.getAttribute('href'),
        className: element.className || null,
        disabled: element.hasAttribute('disabled') || element.classList.contains('disabled'),
      }));
    }
    const status = row.locator('#pilihStatus').first();
    if (await status.count()) {
      controls.StatusKontrak = await status.evaluate((element) => ({
        text: (element.textContent || '').replace(/\\s+/g, ' ').trim(),
        href: element.getAttribute('href'),
        className: element.className || null,
        disabled: element.hasAttribute('disabled') || element.classList.contains('disabled'),
      }));
    }
    return {
      url: this.page.url(),
      controls
    };
  }
}

instrumentStepEvidence(SskkPage, {
  'uploadDocument': 'Dokumen SSKK tersimpan',
  'savePayment': 'Cara pembayaran SSKK tersimpan',
  'inspectList': 'Daftar SSKK terverifikasi'
});
