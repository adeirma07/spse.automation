import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { fillTenderFormField } from '../../tender/finalization-server.page.js';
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
  signingOfficerTitle: 'input[name="bap.jabatan_penandatangan_sk"]',
  providerRepresentative: 'input[name="bap.kontrak_wakil_penyedia"]',
  providerRepresentativeTitle: 'input[name="bap.kontrak_jabatan_wakil"]',
  bapNumber: 'input[name="bap.bap_no"]',
  bapDate: 'input[name="bap.bap_tgl"]',
  bastNumber: 'input[name="bap.bast_no"]',
  bastDate: 'input[name="bap.bast_tgl"]',
});

export class PaymentPage {
  constructor(page) {
    this.page = page;
  }

  async completePhysicalProgress() {
    if (!this.paymentListUrl) throw new Error('Buka Pembayaran sebelum mengubah progres.');
    await this.page.goto(this.paymentListUrl, { waitUntil: 'domcontentloaded' });
    const progress = this.page.locator('a.changeProgress');
    await progress.waitFor({
      state: 'visible',
      timeout: 30000
    });
    if (await progress.count() !== 1) throw new Error('Pembayaran Sekaligus harus memiliki tepat satu progres.');
    const before = await progress.getAttribute('nilai');
    if (Number(before) !== 100) {
      await this.page.waitForFunction(() => Boolean(
        window.jQuery && window.BootstrapDialog && window.editabled === true
      ));
      await progress.click();
      const input = this.page.locator('#changeForm input[name="progress"]');
      await input.waitFor({
        state: 'visible',
        timeout: 15000
      });
      await input.fill('100');
      await captureGuideStep(this.page, {
        instruction: 'Simpan progres pekerjaan 100% pada Pembayaran Sekaligus',
        target: input,
        expected: 'Progres 100% tersimpan pada server.',
      });
      const responsePromise = this.page.waitForResponse(response => (
        response.request().method() === 'POST'
        && /\/spse\/pembayaran(?:-pl)?\/simpanprogressfisik/i.test(new URL(response.url()).pathname)
      ));
      await this.page.locator('.modal:visible').getByRole('button', {
        name: 'Simpan',
        exact: true
      }).click();
      assertSuccessfulMutationResponse(await responsePromise, 'Progres pekerjaan');
    }
    await this.page.goto(this.paymentListUrl, { waitUntil: 'domcontentloaded' });
    await progress.waitFor({ state: 'visible' });
    const persisted = await progress.getAttribute('nilai');
    if (Number(persisted) !== 100) throw new Error(`Progres pekerjaan belum 100%: ${persisted}`);
    await captureGuideStep(this.page, {
      instruction: 'Verifikasi progres pekerjaan 100% setelah refresh',
      action: 'Validasi',
      target: progress,
      expected: 'Progres tetap 100% setelah dimuat ulang.',
    });
    return {
      before,
      persisted,
      url: this.page.url(),
      verifiedAt: new Date().toISOString()
    };
  }

  async open(manifest) {
    if (!manifest?.procurementPackageId || !manifest?.flow10SppbjId) {
      throw new Error('Manifest Pembayaran harus memiliki procurementPackageId dan flow10SppbjId.');
    }
    this.procurementPackageId = manifest.procurementPackageId.trim();
    this.sppbjId = manifest.flow10SppbjId.trim();
    this.eKontrakUrl = absoluteUrl(
      this.page,
      `/spse/sppbj-pl/listsppbjpl?plId=${this.procurementPackageId}`
    );
    await this.page.goto(this.eKontrakUrl, { waitUntil: 'domcontentloaded' });
    const row = this.page.locator('tr').filter({ has: this.page.locator(`a[href*="${this.sppbjId}"]`), }).first();
    const paymentLink = row.locator(
      'a[href*="/spse/pembayaran-pl/daftarpembayaranpl"], a[href*="/spse/pembayaran-pl/daftarpembayarannon"]'
    ).first();
    await paymentLink.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const paymentHref = await paymentLink.getAttribute('href');
    const paymentRoute = new URL(paymentHref, this.eKontrakUrl);
    this.contractId = paymentRoute.searchParams.get('kontrakId')
      || paymentRoute.searchParams.get('spkId')
      || '';
    if (!this.contractId) {
      throw new Error('Tautan Pembayaran tidak memiliki kontrakId/spkId.');
    }
    this.paymentListUrl = paymentRoute.href;
    await this.page.goto(this.paymentListUrl, { waitUntil: 'domcontentloaded' });
    const bapLink = this.page.locator(
      `a[href*="/spse/pembayaran-pl/viewbap"][href*="${this.contractId}"]`
    ).first();
    await bapLink.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    this.bapUrl = absoluteUrl(this.page, await bapLink.getAttribute('href'));
    await this.page.goto(this.bapUrl, { waitUntil: 'domcontentloaded' });
    await this.page.getByText('Form Berita Acara Pembayaran', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await this.page.locator(fieldSelectors.bapNumber).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    return this.bapUrl;
  }

  async inspect() {
    const values = {};
    for (const [key, selector] of Object.entries(fieldSelectors)) {
      values[key] = await this.page.locator(selector).inputValue().catch(() => '');
    }
    const amount = await this.page.locator('input[name="bap.besar_pembayaran"]').inputValue().catch(() => '');
    const form = this.page.locator('form').filter({ has: this.page.locator(fieldSelectors.bapNumber), }).first();
    const action = await form.getAttribute('action').catch(() => null);
    return {
      url: this.page.url(),
      formAction: action ? absoluteUrl(this.page, action) : null,
      formMethod: await form.getAttribute('method').catch(() => null),
      fields: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [key, normalizeUiText(value)])
      ),
      paymentAmount: normalizeUiText(amount),
      saveButton: {
        count: await form.locator('button[name="simpan"]').count(),
        enabled: await form.locator('button[name="simpan"]').isEnabled().catch(() => false),
      },
      bodyText: normalizeUiText(await this.page.locator('body').innerText()),
    };
  }

  async fillForm(data) {
    if (!data?.signingOfficerTitle || !data.bapNumber || !data.bapDate
      || !data.bastNumber || !data.bastDate) {
      throw new Error('Data Pembayaran minimal harus memiliki jabatan, nomor/tanggal BAP dan BAST.');
    }
    this.expectedData = { ...data };
    const form = this.page.locator('form').filter({ has: this.page.locator(fieldSelectors.bapNumber), }).first();
    await captureGuideStep(this.page, {
      instruction: 'Isi formulir Pembayaran dengan jabatan penandatangan SK, BAP, dan BAST',
      action: 'Isi',
      target: form,
      expected: 'Data Berita Acara Pembayaran dan Serah Terima terisi pada form PPK.',
    });
    const values = {
      signingOfficerTitle: data.signingOfficerTitle,
      providerRepresentative: data.providerRepresentative,
      providerRepresentativeTitle: data.providerRepresentativeTitle,
      bapNumber: data.bapNumber,
      bapDate: data.bapDate,
      bastNumber: data.bastNumber,
      bastDate: data.bastDate,
    };
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || value === null) continue;
      const input = form.locator(fieldSelectors[key]);
      await fillTenderFormField(input, String(value));
    }
    await captureGuideStep(this.page, {
      instruction: 'Pastikan BAP dan BAST yang akan disimpan sudah terlihat benar',
      action: 'Validasi',
      target: form,
      expected: `Nomor BAP ${data.bapNumber} dan nomor BAST ${data.bastNumber} terlihat sebelum disimpan.`,
    });
  }

  async validatePersisted(data) {
    const current = await this.inspect();
    for (const [key, label] of [
      ['signingOfficerTitle', 'Jabatan penandatangan SK'],
      ['bapNumber', 'Nomor BAP'],
      ['bapDate', 'Tanggal BAP'],
      ['bastNumber', 'Nomor BAST'],
      ['bastDate', 'Tanggal BAST'],
    ]) {
      assertPersistedText(current.fields[key], data[key], label);
    }
    if (data.providerRepresentative) {
      assertPersistedText(
        current.fields.providerRepresentative,
        data.providerRepresentative,
        'Wakil sah penyedia pembayaran'
      );
    }
    return {
      ...current,
      persisted: true
    };
  }

  async save() {
    if (!this.bapUrl || !this.expectedData) {
      throw new Error('Panggil open(manifest) dan fillForm(data) sebelum menyimpan Pembayaran.');
    }
    const form = this.page.locator('form').filter({ has: this.page.locator(fieldSelectors.bapNumber), }).first();
    const saveButton = form.locator('button[name="simpan"]');
    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan untuk menyimpan Berita Acara Pembayaran dan BAST',
      target: saveButton,
      expected: 'Data Pembayaran tersimpan dan dapat dibaca kembali dari server.',
    });
    const actionAttr = await form.getAttribute('action').catch(() => '');
    const actionPath = actionAttr ? new URL(actionAttr, this.page.url()).pathname : '';
    const responsePromise = this.page.waitForResponse((response) => (
      response.request().method() === 'POST'
      && (
        (actionPath && new URL(response.url()).pathname === actionPath)
        || /\/spse\/pembayaran(?:-pl)?\/simpanbap/i.test(new URL(response.url()).pathname)
      )
    ), { timeout: 30000 }).catch(() => null);
    await saveButton.click();
    const response = await responsePromise;
    const submitStatus = assertSuccessfulMutationResponse(response, 'Penyimpanan Pembayaran e-Kontrak');
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.waitForTimeout(1500);
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    if (!/viewbap/i.test(new URL(this.page.url()).pathname)) {
      await this.page.goto(this.bapUrl, { waitUntil: 'domcontentloaded' });
    }
    await this.page.locator(fieldSelectors.bapNumber).waitFor({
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

  async inspectEkontrakList() {
    await this.page.goto(this.eKontrakUrl, { waitUntil: 'domcontentloaded' });
    const row = this.page.locator('tr').filter({ has: this.page.locator(`a[href*="${this.sppbjId}"]`), }).first();
    const controls = {};
    for (const key of ['Kontrak', 'SSKK/SUSPK', 'SPP', 'Pembayaran', 'Penilaian']) {
      const control = row.getByRole('link', {
        name: key,
        exact: true
      }).first();
      if (await control.count() === 0) continue;
      controls[key] = await control.evaluate((element) => ({
        text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
        href: element.getAttribute('href'),
        className: element.className || null,
        disabled: element.hasAttribute('disabled') || element.classList.contains('disabled'),
      }));
    }
    const status = row.locator('#pilihStatus').first();
    if (await status.count()) {
      controls.StatusKontrak = await status.evaluate((element) => ({
        text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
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

instrumentStepEvidence(PaymentPage, {
  'save': 'Pembayaran tersimpan',
  'validatePersisted': 'Pembayaran terverifikasi'
});
