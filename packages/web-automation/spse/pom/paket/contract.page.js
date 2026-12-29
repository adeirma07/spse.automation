import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import {
  assertExactUiMessage,
  assertPersistedText,
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../../utils/mutation-evidence.js';

export class ContractPage {
  constructor(page) {
    this.page = page;
  }

  async open(manifest) {
    if (!manifest.flow10SppbjId) throw new Error('Manifest belum memiliki flow10SppbjId');
    this.isSpk = /Pengadaan Langsung/i.test(manifest.metodePemilihan || '');
    const targetPath = this.isSpk
      ? `/spse/spk-pl/spkpl?sppbjId=${manifest.flow10SppbjId}`
      : `/spse/surat-perjanjian-pl/suratperjanjianppkpl?sppbjId=${manifest.flow10SppbjId}`;
    const expectedHeading = this.isSpk
      ? 'Form Surat Perintah Kerja'
      : 'Form Surat Perjanjian';
    const url = new URL(targetPath, this.page.url()).href;
    this.detailUrl = url;
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.page.getByText(expectedHeading, { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000
    });
    return url;
  }

  async fillForm(data) {
    this.expectedData = { ...data, };
    if (this.isSpk) {
      const form = this.page.locator('#formPesanan');
      await captureGuideStep(this.page, {
        instruction: 'Isi formulir Surat Perintah Kerja (SPK) dengan lingkup pekerjaan, nomor, tanggal, pihak penyedia, rekening, dan informasi nilai kontrak',
        action: 'Isi',
        target: form,
        expected: 'Data SPK terisi dan nilai kontrak mengikuti hasil negosiasi/SPPBJ.',
      });
      await form.locator('textarea[name="spk.kontrak_lingkup_pekerjaan"]').fill(data.scope);
      await this.page.evaluate((scopeText) => {
        if (window.jQuery && window.jQuery('#ruangLingkupPekerjaan').data('trumbowyg')) {
          window.jQuery('#ruangLingkupPekerjaan').trumbowyg('html', scopeText);
        }
      }, data.scope);
      await form.locator('input[name="spk.spk_no"]').fill(data.contractNumber);
      const dateInput = form.locator('input[name="spk.spk_tgl"]');
      await dateInput.click();
      await dateInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await dateInput.type(data.contractDate);
      await dateInput.press('Tab');
      await form.locator('input[name="content.kota_pesanan"]').fill(data.city);
      await form.locator('input[name="spk.jabatan_ppk_kontrak"]').fill(data.ppkTitle);
      await form.locator('input[name="spk.no_sk_ppk_kontrak"]').fill(data.ppkSkNumber);
      await form.locator('input[name="spk.spk_wakil_penyedia"]').fill(data.providerRepresentative);
      await form.locator('input[name="spk.spk_jabatan_wakil"]').fill(data.providerRepresentativeTitle);
      await form.locator('input[name="spk.spk_nama_bank"]').fill(data.bankName);
      await form.locator('input[name="spk.spk_norekening"]').fill(data.bankAccount);
      const pdnInput = form.locator('input[name="spk.nilai_pdn"]');
      await pdnInput.click();
      await pdnInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await pdnInput.type(data.pdnValue);
      const umkInput = form.locator('input[name="spk.nilai_umk"]');
      await umkInput.click();
      await umkInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await umkInput.type(data.umkValue);
      await umkInput.press('Tab');
      await form.locator('input[name="content.waktu_penyelesaian"]').fill(data.completionTime || '30 hari kalender');
      const startDateInput = form.locator('input[name="tgl_diterima"]');
      await startDateInput.click();
      await startDateInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await startDateInput.type(data.receivedDate || data.contractDate);
      await startDateInput.press('Tab');
      const endDateInput = form.locator('input[name="tgl_selesai"]');
      await endDateInput.click();
      await endDateInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await endDateInput.type(data.completionDate || data.contractDate);
      await endDateInput.press('Tab');
      await captureGuideStep(this.page, {
        instruction: 'Pastikan seluruh nilai dan data wajib SPK sudah terlihat terisi sebelum disimpan',
        action: 'Validasi',
        target: form,
        expected: 'Nilai PDN terlihat 0 dan nilai UMK/kontrak konsisten dengan SPPBJ.',
      });
      return;
    }
    const form = this.page.locator('#formPerjanjian');
    await captureGuideStep(this.page, {
      instruction: 'Isi formulir Surat Perjanjian dengan lingkup pekerjaan, nomor, tanggal, pihak penyedia, rekening, dan informasi nilai kontrak',
      action: 'Isi',
      target: form,
      expected: 'Data kontrak terisi dan nilai kontrak mengikuti hasil negosiasi/SPPBJ.',
    });
    await form.locator('textarea[name="kontrak.kontrak_lingkup_pekerjaan"]').fill(data.scope);
    await form.locator('input[name="kontrak.kontrak_no"]').fill(data.contractNumber);
    const dateInput = form.locator('input[name="kontrak.kontrak_tanggal"]');
    await dateInput.click();
    await dateInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await dateInput.type(data.contractDate);
    await dateInput.press('Tab');
    await form.locator('input[name="kontrak.kontrak_kota"]').fill(data.city);
    await form.locator('input[name="kontrak.jabatan_ppk_kontrak"]').fill(data.ppkTitle);
    await form.locator('input[name="kontrak.no_sk_ppk_kontrak"]').fill(data.ppkSkNumber);
    await form.locator('input[name="kontrak.kontrak_wakil_penyedia"]').fill(data.providerRepresentative);
    await form.locator('input[name="kontrak.kontrak_jabatan_wakil"]').fill(data.providerRepresentativeTitle);
    await form.locator('input[name="kontrak.kontrak_nama_bank"]').fill(data.bankName);
    await form.locator('input[name="kontrak.kontrak_norekening"]').fill(data.bankAccount);
    await form.locator('input[name="kontrak.kontrak_namapemilikrekening"]').fill(data.bankAccountOwner);
    const pdnInput = form.locator('input[name="kontrak.nilai_pdn"]');
    await pdnInput.click();
    await pdnInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await pdnInput.type(data.pdnValue);
    const umkInput = form.locator('input[name="kontrak.nilai_umk"]');
    await umkInput.fill(data.umkValue);
    await umkInput.press('Tab');
    await form.locator('textarea[name="kontrak.kontrak_lingkup"]').fill(data.additionalInformation);
    await captureGuideStep(this.page, {
      instruction: 'Pastikan seluruh nilai dan data wajib kontrak sudah terlihat terisi sebelum disimpan',
      action: 'Validasi',
      target: form,
      expected: 'Nilai PDN terlihat 0 dan nilai UMK/kontrak konsisten dengan SPPBJ.',
    });
  }

  async save() {
    if (!this.detailUrl || !this.expectedData) {
      throw new Error(
        'Panggil open(manifest) dan fillForm(data) sebelum menyimpan kontrak.'
      );
    }
    const saveButton = this.page.locator('#save');
    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan untuk menyimpan draf Surat Perjanjian',
      target: saveButton,
      expected: 'Draf kontrak tersimpan dan tersedia untuk ditinjau pada alur E-Kontrak.',
    });
    const submitPath = this.isSpk
      ? '/spse/spk-pl/simpanspk'
      : '/spse/surat-perjanjian-pl/simpansuratperjanjianpl';
    const submitResponsePromise = this.page.waitForResponse(
      (response) => response.url().includes(submitPath)
        && response.request().method() === 'POST',
      { timeout: 30000 }
    ).catch(() => null);
    await saveButton.click();
    const visibleConfirmButtons = this.page.locator('button:visible').filter({ hasText: /^(Ya|OK|Simpan)$/i });
    if (await visibleConfirmButtons.count()) {
      await visibleConfirmButtons.last().click({ force: true }).catch(() => null);
    }
    const submitResponse = await submitResponsePromise;
    const submitStatus = assertSuccessfulMutationResponse(
      submitResponse,
      this.isSpk ? 'Penyimpanan draf SPK' : 'Penyimpanan draf Surat Perjanjian'
    );
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.waitForTimeout(3000);
    const bodyText = ((await this.page.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim();
    if (!this.isSpk) {
      assertExactUiMessage(
        bodyText,
        'Surat Kontrak berhasil disimpan',
        'Penyimpanan draf Surat Perjanjian'
      );
    } else if (/wajib|harus diisi|tidak valid|gagal/i.test(bodyText)) {
      throw new Error(`Penyimpanan SPK gagal pada UI: ${bodyText.slice(0, 500)}`);
    }
    const persisted = await this.validatePersisted(this.expectedData);
    return {
      url: this.detailUrl,
      bodyText,
      submitStatus,
      response: buildHttpMutationEvidence(submitResponse),
      persisted,
      saved: true,
    };
  }

  async validatePersisted(data) {
    const current = await this.inspectCurrent(data);
    assertPersistedText(
      current.contractNumber,
      data.contractNumber,
      'Nomor Surat Perjanjian'
    );
    assertPersistedText(
      current.scope,
      data.scope,
      'Lingkup pekerjaan kontrak'
    );
    return {
      ...current,
      persisted: true,
    };
  }

  async inspectCurrent(data) {
    if (!this.detailUrl) {
      throw new Error('URL Surat Perjanjian belum tersedia untuk validasi.');
    }
    if (!data?.contractNumber || !data?.scope) {
      throw new Error(
        'Nomor dan lingkup kontrak wajib tersedia untuk validasi persisted.'
      );
    }
    await this.page.goto(this.detailUrl, { waitUntil: 'domcontentloaded' });
    const form = this.page.locator(this.isSpk ? '#formPesanan' : '#formPerjanjian');
    await form.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const persistedNumber = await form.locator(
      this.isSpk ? 'input[name="spk.spk_no"]' : 'input[name="kontrak.kontrak_no"]'
    ).inputValue();
    const persistedScope = await form.locator(
      this.isSpk ? 'textarea[name="spk.kontrak_lingkup_pekerjaan"]' : 'textarea[name="kontrak.kontrak_lingkup_pekerjaan"]'
    ).inputValue();
    const contractNumber = persistedNumber.trim();
    const scope = normalizeUiText(persistedScope);
    const expectedNumber = data.contractNumber.trim();
    const expectedScope = normalizeUiText(data.scope);
    return {
      detailUrl: this.page.url(),
      contractNumber,
      scope,
      empty: !contractNumber && !scope,
      persisted: contractNumber === expectedNumber && scope === expectedScope,
    };
  }

  async verifyExisting(manifest, data) {
    await this.open(manifest);
    const persisted = await this.validatePersisted(data);
    return {
      url: this.detailUrl,
      persisted,
      saved: true,
      alreadyPersisted: true,
    };
  }
}

instrumentStepEvidence(ContractPage, {
  'save': 'Draf kontrak tersimpan',
  'validatePersisted': 'Draf kontrak terverifikasi'
});
