import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import {
  extractSppbjIdFromPayload,
  extractSppbjIdFromUrl,
} from '../../utils/sppbj-identity.js';
import {
  assertExactUiMessage,
  assertPersistedActionLabel,
  assertPersistedText,
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../../utils/mutation-evidence.js';

export class SppbjPage {
  constructor(page) {
    this.page = page;
  }

  async open(manifest) {
    if (typeof manifest?.procurementPackageId !== 'string'
      || !manifest.procurementPackageId.trim()) {
      throw new Error('Manifest belum memiliki procurementPackageId.');
    }
    this.procurementPackageId = manifest.procurementPackageId.trim();
    this.isConsultancy = /Jasa Konsultansi/i.test(manifest.jenisPengadaan || '');
    const url = new URL(
      `/spse/sppbj-pl/sppbjppkpl?plId=${this.procurementPackageId}`,
      this.page.url()
    ).href;
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.page.getByText('Form Surat Penunjukan Penyedia Barang/Jasa (SPPBJ)', { exact: false, }).waitFor({
      state: 'visible',
      timeout: 30000
    });
    return url;
  }

  async fillForm(data) {
    if (typeof data?.sppbjNumber !== 'string'
      || !data.sppbjNumber.trim()) {
      throw new Error('Nomor SPPBJ wajib tersedia sebelum form diisi.');
    }
    this.sppbjNumber = data.sppbjNumber.trim();
    const form = this.page.locator('#formSppbj');
    if (await form.count() !== 1) {
      throw new Error('Form SPPBJ harus tersedia tepat satu kali.');
    }
    if (data.providerQuery) {
      const providerPattern = new RegExp(
        `^\\s*${String(data.providerQuery).replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&'
        )}\\s*$`,
        'i'
      );
      const selectedRadio = form.locator('input[type="radio"]:checked').first();
      const winnerRow = selectedRadio.locator('xpath=ancestor::tr[1]');
      const winnerCell = winnerRow.locator('td').nth(1);
      const winnerText = normalizeUiText(await winnerCell.evaluate(cell => {
        const copy = cell.cloneNode(true);
        copy.querySelectorAll('.badge-oap, script, style').forEach(node => node.remove());
        return copy.textContent;
      }));
      if (!winnerText || !providerPattern.test(winnerText.split('*')[0].trim())) {
        throw new Error(
          `Pemenang exact "${data.providerQuery}" pada form SPPBJ harus unik.`
          + ` Nama terbaca: ${JSON.stringify(winnerText.split('*')[0].trim())}. Pola: ${providerPattern.source}`
        );
      }
    }
    await captureGuideStep(this.page, {
      instruction: 'Isi formulir SPPBJ dengan nomor, lampiran, tanggal, kota, jabatan, dan alamat satker',
      action: 'Isi',
      target: form,
      expected: 'Seluruh field wajib SPPBJ terisi dan Penyedia pemenang sudah terpilih.',
    });
    await form.locator('input[name="sppbj.sppbj_no"]').fill(data.sppbjNumber);
    await form.locator('input[name="sppbj.sppbj_lamp"]').fill(data.attachmentDescription);
    const dateInput = form.locator('input[name="sppbj.sppbj_tgl_kirim"]');
    await dateInput.click();
    await dateInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await dateInput.type(data.date);
    await dateInput.press('Tab');
    await form.locator('input[name="sppbj.sppbj_kota"]').fill(data.city);
    await form.locator('input[name="sppbj.jabatan_ppk_sppbj"]').fill(data.ppkTitle);
    await form.locator('input[name="sppbj.alamat_satker"]').fill(data.satkerAddress);
    for (const [name, value] of [
      ['jaminan_pelaksanaan', data.guaranteeValue],
      ['masa_berlaku_jaminan', data.guaranteeDays],
    ]) {
      const input = form.locator(`input[name="sppbj.${name}"]`);
      if (this.isConsultancy && await input.count() === 0) continue;
      await input.fill(value);
    }
    this.expectedData = await this.readFormFields(form);
    return this.expectedData;
  }

  async readFormFields(form = this.page.locator('#formSppbj')) {
    const selectors = {
      sppbjNumber: 'input[name="sppbj.sppbj_no"]',
      attachmentDescription: 'input[name="sppbj.sppbj_lamp"]',
      date: 'input[name="sppbj.sppbj_tgl_kirim"]',
      city: 'input[name="sppbj.sppbj_kota"]',
      ppkTitle: 'input[name="sppbj.jabatan_ppk_sppbj"]',
      satkerAddress: 'input[name="sppbj.alamat_satker"]',
      guaranteeValue: 'input[name="sppbj.jaminan_pelaksanaan"]',
      guaranteeDays: 'input[name="sppbj.masa_berlaku_jaminan"]',
    };
    const fields = {};
    for (const [field, selector] of Object.entries(selectors)) {
      const input = form.locator(selector);
      if (this.isConsultancy && ['guaranteeValue', 'guaranteeDays'].includes(field)
        && await input.count() === 0) {
        fields[field] = null;
        continue;
      }
      if (await input.count() !== 1) {
        throw new Error(`Field SPPBJ ${field} harus tersedia tepat satu kali.`);
      }
      fields[field] = (await input.inputValue()).trim();
      if (!fields[field]) throw new Error(`Field SPPBJ ${field} tidak boleh kosong.`);
    }
    return fields;
  }

  async save() {
    if (!this.procurementPackageId || !this.sppbjNumber) {
      throw new Error(
        'Panggil open(manifest) dan fillForm(data) sebelum menyimpan SPPBJ.'
      );
    }
    const saveButton = this.page.locator('button[name="simpan"]');
    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan untuk menerbitkan SPPBJ',
      target: saveButton,
      expected: 'SPPBJ tersimpan dan tampil pada daftar e-Kontrak PPK.',
    });
    const blacklistResponsePromise = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname
        === '/spse/sppbj-pl/pengecekanblacklist'
        && response.request().method() === 'POST',
      { timeout: 30000 }
    );
    const submitResponsePromise = this.page.waitForResponse(
      (response) => new URL(response.url()).pathname
        === '/spse/sppbj-pl/simpansppbjpl'
        && response.request().method() === 'POST',
      { timeout: 30000 }
    ).catch(() => null);
    await saveButton.click();
    const blacklistResponse = await blacklistResponsePromise;
    assertSuccessfulMutationResponse(
      blacklistResponse,
      'Pemeriksaan Daftar Hitam sebelum SPPBJ'
    );
    const confirmation = this.page.getByRole('dialog', { name: /Konfirmasi/i, }).getByRole('button', {
      name: 'Ya',
      exact: true,
    }).or(this.page.locator('#confirmation').getByRole('button', {
      name: 'Ya',
      exact: true,
    })).first();
    await confirmation.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik Ya pada konfirmasi pemeriksaan Daftar Hitam SPPBJ',
      target: confirmation,
      expected: 'SPPBJ dikirim untuk disimpan.',
    });
    await confirmation.click({ force: true });
    const submitResponse = await submitResponsePromise;
    const submitStatus = assertSuccessfulMutationResponse(
      submitResponse,
      'Penyimpanan SPPBJ'
    );
    const responseLocation = submitResponse?.headers().location || null;
    const responseBody = submitResponse
      ? await submitResponse.text().catch(() => '')
      : '';
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const postSaveUrl = this.page.url();
    const bodyText = ((await this.page.locator('body').innerText()) || '')
      .replace(/\s+/g, ' ').trim();
    const responseSppbjId = extractSppbjIdFromUrl(
      responseLocation,
      postSaveUrl
    ) || extractSppbjIdFromPayload(responseBody);
    const redirectSppbjId = extractSppbjIdFromUrl(postSaveUrl);
    const verified = await this.verifySavedSppbj(
      responseSppbjId || redirectSppbjId
    );
    const persisted = await this.validatePersistedSppbj(verified.detailUrl);
    return {
      url: postSaveUrl,
      bodyText,
      submitStatus,
      response: buildHttpMutationEvidence(submitResponse),
      blacklistResponse: buildHttpMutationEvidence(blacklistResponse),
      responseLocation,
      flow10SppbjId: verified.sppbjId,
      sppbjIdSource: verified.source,
      savedUrl: verified.detailUrl,
      listUrl: verified.listUrl,
      persisted,
      saved: true,
    };
  }

  async validatePersistedSppbj(detailUrl) {
    await this.page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    const form = this.page.locator('#formSppbj');
    await form.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const fields = await this.readFormFields(form);
    const savedNumber = fields.sppbjNumber;
    assertPersistedText(savedNumber, this.sppbjNumber, 'Nomor SPPBJ');
    if (this.expectedData) {
      for (const [field, expected] of Object.entries(this.expectedData)) {
        if (this.isConsultancy && ['guaranteeValue', 'guaranteeDays'].includes(field)
          && fields[field] === null) continue;
        if (!(field in fields)) continue;
        assertPersistedText(fields[field], expected, `Field SPPBJ ${field}`);
      }
    }
    return {
      detailUrl: this.page.url(),
      sppbjNumber: savedNumber.trim(),
      fields,
      guaranteeFieldsNotRendered: this.isConsultancy
        && fields.guaranteeValue === null && fields.guaranteeDays === null,
      persisted: true,
    };
  }

  async verifyExisting(manifest, expectedNumber) {
    const existing = await this.findExisting(manifest, expectedNumber);
    if (!existing) {
      throw new Error(
        `SPPBJ ${this.sppbjNumber} belum ditemukan saat resume.`
      );
    }
    return existing;
  }

  async loadSppbjList(listUrl) {
    if (typeof this.page.waitForResponse !== 'function') {
      await this.page.goto(listUrl, { waitUntil: 'domcontentloaded' });
      return null;
    }
    // DataTables loads after DOMContentLoaded. Wait for server data before
    // treating an absent link as permission to create another SPPBJ.
    const pending = this.page.waitForResponse(response => (
      new URL(response.url()).pathname === '/spse/dt/ppk-sppbjpl'
    ), { timeout: 30000 });
    await this.page.goto(listUrl, { waitUntil: 'domcontentloaded' });
    const response = await pending;
    if (!response.ok()) {
      throw new Error(`Daftar SPPBJ gagal dimuat: HTTP ${response.status()}.`);
    }
    return response.json();
  }

  async findExisting(manifest, expectedData) {
    if (typeof manifest?.procurementPackageId !== 'string'
      || !manifest.procurementPackageId.trim()) {
      throw new Error(
        'Manifest pencarian SPPBJ wajib memiliki procurementPackageId.'
      );
    }
    this.procurementPackageId = manifest.procurementPackageId.trim();
    this.isConsultancy = /Jasa Konsultansi/i.test(manifest.jenisPengadaan || '');
    this.expectedData = expectedData && typeof expectedData === 'object'
      ? expectedData
      : null;
    this.sppbjNumber = String(
      this.expectedData?.sppbjNumber
        || expectedData
        || manifest.flow10SppbjNumber
        || ''
    ).trim();
    if (!this.sppbjNumber) {
      throw new Error('Nomor SPPBJ wajib tersedia untuk pencarian resume.');
    }
    const listUrl = new URL(
      `/spse/sppbj-pl/listsppbjpl?plId=${this.procurementPackageId}`,
      this.page.url()
    ).href;
    let listData = null;
    try {
      listData = await this.loadSppbjList(listUrl);
    } catch (error) {
      if (!/HTTP 500/.test(error.message)) throw error;
      return null;
    }
    const bodyText = normalizeUiText(
      await this.page.locator('body').innerText()
    );
    if (/tidak diizinkan|unauthorized|forbidden/i.test(bodyText)) {
      throw new Error(
        `Daftar SPPBJ paket ${this.procurementPackageId} tidak dapat diakses.`
      );
    }
    const numberLinks = this.page.getByRole('link', {
      name: this.sppbjNumber,
      exact: true,
    });
    if (JSON.stringify(listData).includes(this.sppbjNumber) && typeof numberLinks.waitFor === 'function') {
      await numberLinks.waitFor({
        state: 'visible',
        timeout: 30000
      });
    }
    const numberLinkCount = await numberLinks.count();
    if (numberLinkCount > 1) {
      throw new Error(`Nomor SPPBJ exact ${this.sppbjNumber} tidak unik.`);
    }
    const exactNumberVisible = numberLinkCount === 1
      && await numberLinks.isVisible({ timeout: 5000 }).catch(() => false);
    if (!exactNumberVisible) return null;

    const verified = await this.verifySavedSppbj(
      manifest.flow10SppbjId || null
    );
    const persisted = await this.validatePersistedSppbj(verified.detailUrl);
    return {
      flow10SppbjId: verified.sppbjId,
      savedUrl: verified.detailUrl,
      listUrl: verified.listUrl,
      sppbjIdSource: verified.source,
      persisted,
      saved: true,
      alreadyPersisted: true,
    };
  }

  async verifySavedSppbj(candidateId) {
    const listUrl = new URL(
      `/spse/sppbj-pl/listsppbjpl?plId=${this.procurementPackageId}`,
      this.page.url()
    ).href;
    await this.loadSppbjList(listUrl);
    const numberLink = this.page.getByRole('link', {
      name: this.sppbjNumber,
      exact: true,
    });
    const firstLink = typeof numberLink.first === 'function' ? numberLink.first() : numberLink;
    if (typeof firstLink.waitFor === 'function') {
      await firstLink.waitFor({
        state: 'visible',
        timeout: 30000
      });
    }
    const numberLinkCount = await numberLink.count();
    if (numberLinkCount > 1) {
      throw new Error(`Nomor SPPBJ exact ${this.sppbjNumber} tidak unik.`);
    }
    const scopedLinks = numberLink;
    const linkCount = await scopedLinks.count();
    for (let index = 0; index < linkCount; index += 1) {
      const link = scopedLinks.nth(index);
      const href = await link.getAttribute('href');
      const sppbjId = extractSppbjIdFromUrl(href, listUrl);
      if (!sppbjId || (candidateId && sppbjId !== candidateId)) {
        continue;
      }
      const detailUrl = new URL(href, listUrl).href;
      return {
        sppbjId,
        detailUrl,
        listUrl,
        source: candidateId ? 'response_or_redirect_and_list' : 'sppbj_list',
      };
    }
    throw new Error(
      `SPPBJ ${this.sppbjNumber} belum ditemukan pada daftar paket `
      + `${this.procurementPackageId}; ID tidak dapat divalidasi.`
    );
  }

  async sendContractInvitation(manifest, data) {
    const sppbjUrl = new URL(
      `/spse/sppbj-pl/sppbjppkpl?plId=${manifest.procurementPackageId}&sppbjId=${manifest.flow10SppbjId}`,
      this.page.url()
    ).href;
    await this.page.goto(sppbjUrl, { waitUntil: 'domcontentloaded' });
    const inviteLink = this.page.locator('#kirimEmail');
    await inviteLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const currentInvitationLabel = ((await inviteLink.innerText()) || '').trim();
    if (/^Kirim Ulang$/i.test(currentInvitationLabel)) {
      const persisted = await this.verifyContractInvitation(manifest);
      return {
        ...persisted,
        sent: true,
        alreadySent: true,
        submitStatus: null,
        response: null,
      };
    }
    await captureGuideStep(this.page, {
      instruction: 'Klik Kirim pada kolom Undangan Kontrak untuk membuka formulir undangan',
      target: inviteLink,
      expected: 'Formulir undangan kontrak untuk ANGSAE BARU terbuka.',
    });
    await inviteLink.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const form = this.page.locator('#form-undang-kontrak');
    await form.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Isi waktu, tempat, mekanisme, dokumen yang dibawa, dan pihak yang hadir',
      action: 'Isi',
      target: form,
      expected: 'Seluruh data wajib undangan kontrak terisi.',
    });
    for (const [selector, value] of [
      ['#datetime-start', data.invitationStart],
      ['#datetime-end', data.invitationEnd],
    ]) {
      const input = form.locator(selector);
      await input.click();
      await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await input.type(value);
      await input.press('Tab');
    }
    await form.locator('textarea[name="tempat"]').fill(data.invitationPlace);
    await form.locator('select[name="is_online"]').selectOption(data.invitationOnline);
    if (data.invitationOnline === 'true') {
      await form.locator('textarea[name="link_pembuktian"]').fill(data.invitationLink);
    }
    await form.locator('textarea[name="dibawa"]').fill(data.invitationBring);
    await form.locator('textarea[name="hadir"]').fill(data.invitationAttend);
    await captureGuideStep(this.page, {
      instruction: 'Klik Kirim untuk mengirim undangan kontrak kepada ANGSAE BARU',
      target: form.locator('#kirim_pesan'),
      expected: 'Undangan kontrak terkirim melalui email dan inbox Penyedia.',
    });
    const responsePromise = this.page.waitForResponse(
      (response) => response.url().includes('/spse/sppbj-pl/submitundanganpl')
        && response.request().method() === 'POST',
      { timeout: 30000 }
    ).catch(() => null);
    await form.locator('#kirim_pesan').click();
    const response = await responsePromise;
    const submitStatus = assertSuccessfulMutationResponse(
      response,
      'Pengiriman undangan kontrak'
    );
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.waitForTimeout(2000);
    const bodyText = ((await this.page.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim();
    assertExactUiMessage(
      bodyText,
      'Undangan berhasil terkirim.',
      'Pengiriman undangan kontrak'
    );
    const persisted = await this.verifyContractInvitation(manifest);
    return {
      url: sppbjUrl,
      bodyText,
      submitStatus,
      response: buildHttpMutationEvidence(response),
      ...persisted,
      sent: true,
      alreadySent: false,
    };
  }

  async verifyContractInvitation(manifest) {
    if (!manifest?.procurementPackageId || !manifest?.flow10SppbjId) {
      throw new Error(
        'Manifest undangan kontrak wajib memiliki ID paket dan ID SPPBJ.'
      );
    }
    const sppbjUrl = new URL(
      `/spse/sppbj-pl/sppbjppkpl?plId=${manifest.procurementPackageId}&sppbjId=${manifest.flow10SppbjId}`,
      this.page.url()
    ).href;
    await this.page.goto(sppbjUrl, { waitUntil: 'domcontentloaded' });
    const inviteLink = this.page.locator('#kirimEmail');
    await inviteLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const invitationLabel = assertPersistedActionLabel(
      await inviteLink.innerText(),
      /^Kirim Ulang$/i,
      'Undangan kontrak'
    );
    return {
      persistedUrl: this.page.url(),
      invitationLabel,
      persisted: true,
    };
  }
}

instrumentStepEvidence(SppbjPage, {
  'save': 'SPPBJ tersimpan',
  'verifySavedSppbj': 'SPPBJ terverifikasi',
  'sendContractInvitation': 'Undangan kontrak terkirim',
  'verifyContractInvitation': 'Undangan kontrak terverifikasi'
});
