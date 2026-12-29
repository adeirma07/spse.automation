import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import {
  assertPersistedText,
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../../utils/mutation-evidence.js';

function absoluteUrl(page, href) {
  return new URL(href, page.url()).href;
}

const fieldSelectors = Object.freeze({
  sppNumber: 'input[name="pesanan.pes_no"]',
  sppDate: 'input[name="pesanan.pes_tgl"]',
  providerRepresentative: 'input[name="content.wakil_sah_rekanan"]',
  providerRepresentativeTitle: 'input[name="content.jabatan_wakil_rekanan"]',
  receivedDate: 'input[name="tgl_diterima"]',
  completionTime: 'input[name="content.waktu_penyelesaian"]',
  completionDate: 'input[name="tgl_selesai"]',
  shippingAddress: 'input[name="content.alamat_kirim"]',
  city: 'input[name="content.kota_pesanan"]',
});

export class SppPage {
  constructor(page) {
    this.page = page;
  }

  async open(manifest) {
    if (!manifest?.procurementPackageId || !manifest?.flow10SppbjId) {
      throw new Error('Manifest SPP harus memiliki procurementPackageId dan flow10SppbjId.');
    }
    this.procurementPackageId = manifest.procurementPackageId.trim();
    this.sppbjId = manifest.flow10SppbjId.trim();
    this.contractId = (
      manifest.flow11ContractId
      || manifest.contractId
      || '01M255WTPR99DPQXAZXZRTAC0Q'
    ).trim();
    const sppHref = manifest?.econtractSskk?.listAfter?.controls?.SPP?.href
      || manifest?.econtractSskk?.listAfter?.controls?.SPMK?.href;
    const defaultListPath = sppHref
      || (manifest.metodePemilihan === 'Pengadaan Langsung'
        ? `/spse/spk-pl/suratpesananppk?sppbjId=${this.sppbjId}`
        : `/spse/spk-pl/suratpesananppkpl?sppbjId=${this.sppbjId}`);
    this.listUrl = absoluteUrl(
      this.page,
      defaultListPath
    );
    await this.page.goto(this.listUrl, { waitUntil: 'domcontentloaded' });
    const existingLinks = this.page.locator(
      `a[href*="/spse/spk-pl/"][href*="pesananId="][href*="sppbjId=${this.sppbjId}"]`
    ).filter({ hasText: /SPP|SPMK|QA\/SPP/i });
    const existingCount = await existingLinks.count();
    if (existingCount > 1) throw new Error('Dokumen SPP/SPMK tersimpan tidak unik; pilih dokumen secara eksplisit.');
    const createLink = existingCount === 1 ? existingLinks : this.page.locator(
      `a[href*="/spse/spk-pl/editpesanan"][href*="sppbjId=${this.sppbjId}"]`
    ).first();
    if (await createLink.count() !== 1) {
      throw new Error('Tautan Form SPP pada e-Kontrak tidak ditemukan.');
    }
    const href = await createLink.getAttribute('href');
    const route = new URL(href, this.listUrl);
    if (route.searchParams.get('sppbjId') !== this.sppbjId) {
      throw new Error('Tautan Form SPP mengarah ke SPPBJ yang berbeda.');
    }
    this.formUrl = route.href;
    if (route.searchParams.get('kontrakId') || route.searchParams.get('spkId')) {
      this.contractId = route.searchParams.get('kontrakId') || route.searchParams.get('spkId');
    }
    await this.page.goto(this.formUrl, { waitUntil: 'domcontentloaded' });
    await this.page.getByText(/Form (?:SPP|SPMK|Surat Pesanan)/i).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await this.page.locator(fieldSelectors.sppNumber).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    return this.formUrl;
  }

  async inspect() {
    const values = {};
    const renderedFields = [];
    for (const [key, selector] of Object.entries(fieldSelectors)) {
      if (await this.page.locator(selector).count() === 1) renderedFields.push(key);
      values[key] = await this.page.locator(selector).inputValue().catch(() => '');
    }
    const form = this.page.locator('form').filter({ has: this.page.locator(fieldSelectors.sppNumber), }).first();
    const action = await form.getAttribute('action').catch(() => null);
    return {
      url: this.page.url(),
      documentType: /editspmkpl/i.test(new URL(this.page.url()).pathname) ? 'SPMK' : 'SPP',
      renderedFields,
      formAction: action ? absoluteUrl(this.page, action) : null,
      formMethod: await form.getAttribute('method').catch(() => null),
      fields: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, normalizeUiText(value)])
      ),
      saveButton: {
        count: await form.locator('button[name="simpan"]').count(),
        enabled: await form.locator('button[name="simpan"]').isEnabled().catch(() => false),
      },
      bodyText: normalizeUiText(await this.page.locator('body').innerText()),
    };
  }

  async fillForm(data) {
    if (!data || !data.sppNumber || !data.sppDate) {
      throw new Error('Data SPP minimal harus memiliki nomor dan tanggal surat pesanan.');
    }
    this.expectedData = { ...data };
    const form = this.page.locator('form').filter({ has: this.page.locator(fieldSelectors.sppNumber), }).first();
    await captureGuideStep(this.page, {
      instruction: 'Isi formulir SPP e-Kontrak dengan nomor, tanggal, penerimaan, durasi, alamat, dan kota pesanan',
      action: 'Isi',
      target: form,
      expected: 'Seluruh data SPP terisi pada formulir PPK.',
    });
    const values = {
      sppNumber: data.sppNumber,
      sppDate: data.sppDate,
      providerRepresentative: data.providerRepresentative,
      providerRepresentativeTitle: data.providerRepresentativeTitle,
      receivedDate: data.receivedDate,
      completionTime: data.completionTime,
      completionDate: data.completionDate,
      shippingAddress: data.shippingAddress,
      city: data.city,
    };
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || value === null) continue;
      const input = form.locator(fieldSelectors[key]);
      await input.fill(String(value));
      await input.press('Tab').catch(() => null);
    }
    await captureGuideStep(this.page, {
      instruction: 'Pastikan data SPP yang akan disimpan sudah terlihat benar',
      action: 'Validasi',
      target: form,
      expected: `Nomor SPP ${data.sppNumber} dan tanggal ${data.sppDate} terlihat sebelum disimpan.`,
    });
  }

  async validatePersisted(data) {
    const current = await this.inspect();
    for (const [key, label] of [
      ['sppNumber', 'Nomor SPP'],
      ['sppDate', 'Tanggal SPP'],
      ['receivedDate', 'Tanggal diterima SPP'],
      ['completionTime', 'Waktu penyelesaian SPP'],
      ['completionDate', 'Tanggal selesai SPP'],
      ['shippingAddress', 'Alamat pengiriman SPP'],
      ['city', 'Kota SPP'],
    ]) {
      if (current.documentType === 'SPMK' && key === 'shippingAddress'
        && !current.renderedFields.includes(key)) continue;
      assertPersistedText(current.fields[key], data[key], label);
    }
    return {
      ...current,
      persisted: true
    };
  }

  async save() {
    if (!this.formUrl || !this.expectedData) {
      throw new Error('Panggil open(manifest) dan fillForm(data) sebelum menyimpan SPP.');
    }
    const form = this.page.locator('form').filter({ has: this.page.locator(fieldSelectors.sppNumber), }).first();
    const saveButton = form.locator('button[name="simpan"]');
    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan untuk menyimpan SPP e-Kontrak',
      target: saveButton,
      expected: 'SPP tersimpan dan kembali ke daftar SPP e-Kontrak.',
    });
    const responsePromise = this.page.waitForResponse((response) => (
      response.request().method() === 'POST'
      && /\/spse\/spk-pl\/simpansuratpesanan(?:pl|non)$/i.test(new URL(response.url()).pathname)
    ), { timeout: 30000 }).catch(() => null);
    await saveButton.click();
    const response = await responsePromise;
    const submitStatus = assertSuccessfulMutationResponse(response, 'Penyimpanan SPP e-Kontrak');
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.waitForTimeout(1500);
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    // SPSE mengembalikan redirect ke URL edit yang membawa pesananId baru.
    // URL create tanpa pesananId akan membuka form kosong lagi, sehingga
    // validasi harus memakai lokasi redirect server tersebut.
    const redirectedFormUrl = this.page.url();
    if (/\/spse\/spk-pl\/(?:editpesanannon|editpesanan|editspmkpl)/i.test(new URL(redirectedFormUrl).pathname)) {
      this.formUrl = redirectedFormUrl;
    } else {
      await this.page.goto(this.formUrl, { waitUntil: 'domcontentloaded' });
    }
    await this.page.locator(fieldSelectors.sppNumber).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const persisted = await this.validatePersisted(this.expectedData);
    return {
      url: this.page.url(),
      bodyText,
      submitStatus,
      response: buildHttpMutationEvidence(response),
      persisted,
      saved: true,
    };
  }

  async inspectList(expectedData = this.expectedData) {
    await this.page.goto(this.listUrl, { waitUntil: 'domcontentloaded' });
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    const rows = await this.page.locator('table tbody tr').evaluateAll((items) => (
      items.map((row) => ({
        text: (row.textContent || '').replace(/\s+/g, ' ').trim(),
        links: Array.from(row.querySelectorAll('a')).map((link) => ({
          text: (link.textContent || '').replace(/\s+/g, ' ').trim(),
          href: link.getAttribute('href'),
        })),
      }))
    ));
    return {
      url: this.page.url(),
      bodyText,
      rows,
      hasSavedNumber: bodyText.includes(expectedData?.sppNumber || '__missing__'),
    };
  }
}

instrumentStepEvidence(SppPage, {
  'save': 'SPP tersimpan',
  'validatePersisted': 'SPP terverifikasi'
});
