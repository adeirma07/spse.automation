import { captureGuideStep } from '../../utils/guide-capture.js';
import path from 'node:path';
import {
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../../utils/mutation-evidence.js';

function absoluteUrl(page, href) {
  return new URL(href, page.url()).href;
}

export class StatusContractPage {
  constructor(page, { listUrl = null } = {}) {
    this.page = page;
    this.configuredListUrl = listUrl;
    this.buyerOrigin = new URL(page.url()).hostname === 'pengadaan-preproduction.eproc.dev'
      ? 'https://buyer-preproduction.eproc.dev'
      : 'https://buyer.eproc.dev';
  }

  async open(manifest) {
    if (!manifest?.procurementPackageId || !manifest?.flow10SppbjId) {
      throw new Error('Manifest Status Kontrak harus memiliki procurementPackageId dan flow10SppbjId.');
    }
    this.procurementPackageId = manifest.procurementPackageId.trim();
    this.sppbjId = manifest.flow10SppbjId.trim();
    this.eKontrakUrl = absoluteUrl(
      this.page,
      this.configuredListUrl || `/spse/sppbj-pl/listsppbjpl?plId=${this.procurementPackageId}`
    );
    if (new URL(this.eKontrakUrl).origin !== new URL(this.page.url()).origin
      || !/^\/spse\/sppbj(?:-pl)?\//.test(new URL(this.eKontrakUrl).pathname)) throw new Error('Daftar Status Kontrak berbeda host atau route SPSE.');
    await this.page.goto(this.eKontrakUrl, { waitUntil: 'domcontentloaded' });
    const row = this.page.locator('tr').filter({ has: this.page.locator(`a[href*="${this.sppbjId}"]`), }).first();
    await row.waitFor({
      state: 'visible',
      timeout: 30000
    });
    this.statusControl = row.locator('#pilihStatus').first();
    if (await this.statusControl.count() !== 1) {
      // The current UI renders a plain status cell after the external payment
      // hand-off (there is no #pilihStatus anchor). Keep this state observable
      // so read-only verification can distinguish a pending callback from a
      // missing row/control.
      const statusCell = row.locator('td').nth(8);
      const statusText = normalizeUiText(await statusCell.innerText().catch(() => ''));
      if (!statusText) {
        throw new Error('Kontrol Status Kontrak pada e-Kontrak tidak ditemukan.');
      }
      this.currentStatus = statusText;
      return {
        alreadyFinal: true,
        statusText,
        statusCell: true,
        url: this.eKontrakUrl,
      };
    }
    const statusText = normalizeUiText(await this.statusControl.innerText());
    const statusHref = await this.statusControl.getAttribute('href');
    this.currentStatus = statusText;
    if (!statusHref || statusText.toLowerCase() !== 'pilih') {
      return {
        alreadyFinal: true,
        statusText,
        url: this.eKontrakUrl,
      };
    }
    const route = new URL(statusHref, this.eKontrakUrl);
    if (route.searchParams.get('id') !== this.sppbjId) {
      throw new Error('Kontrol Status Kontrak mengarah ke SPPBJ yang berbeda.');
    }
    this.statusUrl = route.href;
    // Status adalah dialogCR1 fragment. Klik dari daftar menjaga jQuery
    // parent dan delegated handler yang menampilkan action bar Selesai.
    await this.statusControl.click({ noWaitAfter: true });
    const statusRadio = this.page.locator('input[name="status"]').first();
    const modalOpened = await statusRadio.waitFor({
      state: 'visible',
      timeout: 30000,
    }).then(() => true).catch(() => false);
    if (!modalOpened) {
      await this.page.goto(this.eKontrakUrl, { waitUntil: 'domcontentloaded' });
      await this.page.waitForFunction(() => Boolean(window.jQuery), { timeout: 30000 });
      const retryControl = this.page.locator('tr').filter({ has: this.page.locator(`a[href*="${this.sppbjId}"]`), }).first().locator('#pilihStatus').first();
      await retryControl.evaluate((element) => window.jQuery(element).trigger('click'));
      await statusRadio.waitFor({
        state: 'visible',
        timeout: 30000
      });
    }
    return this.statusUrl;
  }

  async inspect() {
    if (!this.statusUrl && this.currentStatus) {
      return {
        url: this.page.url(),
        statusText: this.currentStatus,
        options: [],
        readOnly: true,
      };
    }
    const options = await this.page.locator('input[name="status"]').evaluateAll((inputs) => (
      inputs.map((input) => {
        const label = document.querySelector(`label[for="${input.id}"]`);
        return {
          id: input.id,
          value: input.value,
          label: (label?.textContent || input.parentElement?.textContent || '').replace(/\s+/g, ' ').trim(),
          checked: input.checked,
          disabled: input.disabled,
        };
      })
    ));
    const form = this.page.locator('form').filter({ has: this.page.locator('input[name="status"]') }).first();
    return {
      url: this.page.url(),
      options,
      hiddenStatus: await this.page.locator('#statusKontrak').inputValue().catch(() => ''),
      formAction: await form.getAttribute('action').catch(() => null),
      formMethod: await form.getAttribute('method').catch(() => null),
      saveButton: {
        visible: await this.page.locator('#btnSubmit').isVisible().catch(() => false),
        enabled: await this.page.locator('#btnSubmit').isEnabled().catch(() => false),
      },
      confirmationButton: { visible: await this.page.locator('#btnKonfirmasiPembayaran').isVisible().catch(() => false), },
      bodyText: normalizeUiText(await this.page.locator('body').innerText()),
    };
  }

  async save({
    value = '0', label = 'Selesai', expectedStatuses = [label]
  } = {}) {
    if (!this.statusUrl) {
      throw new Error('Panggil open(manifest) sebelum menyimpan Status Kontrak.');
    }
    const radio = this.page.locator(`input[name="status"][value="${value}"]`);
    if (await radio.count() !== 1) {
      throw new Error(`Pilihan Status Kontrak ${value} tidak ditemukan.`);
    }
    await captureGuideStep(this.page, {
      instruction: `Pilih Status Kontrak: ${label}`,
      target: radio,
      expected: `Status ${label} terpilih sebelum dikirim.`,
    });
    await radio.check();
    // Halaman Status Kontrak dimuat sebagai fragment modal dan listener
    // legacy-nya memakai delegated jQuery change event. Trigger event yang
    // sama setelah check agar action bar `Selesai` muncul di UI terbaru.
    await this.page.waitForFunction(() => Boolean(window.jQuery), { timeout: 30000 });
    await radio.evaluate((element) => {
      element.dispatchEvent(new Event('change', { bubbles: true }));
      if (window.jQuery) {
        window.jQuery(element).trigger('change');
      }
    });
    const confirmation = this.page.locator('#btnKonfirmasiPembayaran');
    await confirmation.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Lanjutkan ke konfirmasi Pembayaran di Luar Sistem untuk Status Kontrak Selesai',
      target: confirmation,
      expected: 'Halaman konfirmasi Pembayaran di Luar Sistem terbuka.',
    });
    await confirmation.click();
    const buyerFrame = await this.waitForBuyerPaymentFrame();
    // Keep the action locator attached to the iframe element itself. The
    // buyer app hydrates/replaces its document after the initial navigation;
    // a locator created from the transient Frame object can otherwise keep
    // retrying against a detached execution context even while the button is
    // visibly enabled.
    const buyerContinue = this.page
      .frameLocator('iframe[title="Pembayaran di Luar Sistem"]')
      .getByRole('button', { name: /Ya, Lanjutkan/i });
    await buyerContinue.waitFor({
      state: 'visible',
      timeout: 30000
    });
    // The buyer iframe hydrates independently from SPSE. On a cold session
    // the React countdown can start only after the static chunks finish
    // loading, so allow a full two minutes before treating the control as a
    // UI failure.
    const confirmTimeout = Number.parseInt(
      process.env.SPSE_STATUS_CONFIRM_TIMEOUT_MS || '120000',
      10
    );
    await this.waitForEnabled(buyerContinue, Number.isFinite(confirmTimeout) ? confirmTimeout : 120000);
    await captureGuideStep(this.page, {
      instruction: 'Konfirmasi Pembayaran di Luar Sistem pada halaman Katalog Elektronik',
      target: buyerContinue,
      expected: `Konfirmasi pembayaran untuk order ${this.contractId || 'ini'} siap dikirim.`,
    });
    const responses = [];
    const responseListener = (response) => {
      const method = response.request().method();
      if (['POST', 'PUT', 'PATCH'].includes(method)) responses.push(response);
    };
    this.page.on('response', responseListener);
    const buyerUrlBefore = buyerFrame.url();
    await buyerContinue.click();
    await this.waitForBuyerProofPage();
    const proof = await this.submitBuyerPaymentProof({
      documentPath: this.paymentProofDocument,
      paymentDate: this.paymentProofDate,
    });
    await this.waitForPaymentCompletion(buyerUrlBefore, 60000);
    this.page.off('response', responseListener);
    const response = responses.find((candidate) => /proposePaymentOutsideSystem/i.test(
      candidate.request().postData() || ''
    )) || responses.find((candidate) => {
      const pathname = new URL(candidate.url()).pathname;
      return !pathname.includes('/cdn-cgi/') && !pathname.includes('/rum');
    }) || responses[0] || null;
    const submitStatus = response
      ? assertSuccessfulMutationResponse(response, 'Konfirmasi Pembayaran di Luar Sistem')
      : null;
    await this.page.waitForTimeout(1500);
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    await this.page.goto(this.eKontrakUrl, { waitUntil: 'domcontentloaded' });
    const persistedStatus = await this.inspectEkontrakStatus();
    if (!expectedStatuses.some(expected => persistedStatus.text.trim().toLowerCase() === expected.toLowerCase())) {
      throw new Error(`Status Kontrak belum menjadi ${expectedStatuses.join('/')}: ${persistedStatus.text || '-'}`);
    }
    return {
      url: this.page.url(),
      label,
      value,
      bodyText,
      submitStatus,
      response: buildHttpMutationEvidence(response),
      proof,
      persistedStatus,
      saved: true,
    };
  }

  async waitForBuyerPaymentFrame() {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const frame = this.page.frames().find((candidate) => (
        candidate.url().startsWith(`${this.buyerOrigin}/payment/pos`)
      ));
      if (frame) return frame;
      await this.page.waitForTimeout(250);
    }
    throw new Error('Iframe Pembayaran di Luar Sistem tidak termuat.');
  }

  async waitForBuyerProofPage() {
    const proofHeading = this.page
      .frameLocator('iframe[title="Pembayaran di Luar Sistem"]')
      .getByRole('heading', { name: 'Unggah Bukti Pembayaran' });
    await proofHeading.waitFor({
      state: 'visible',
      timeout: 60000
    });
  }

  async submitBuyerPaymentProof({ documentPath, paymentDate } = {}) {
    if (!documentPath || !paymentDate) {
      throw new Error('Bukti pembayaran harus memiliki path dokumen dan tanggal pembayaran.');
    }
    const buyer = this.page.frameLocator('iframe[title="Pembayaran di Luar Sistem"]');
    const dateInput = buyer.getByPlaceholder('Pilih Tanggal Pembayaran').first();
    await dateInput.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await dateInput.click();
    const calendar = buyer.getByRole('dialog').last();
    await calendar.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const parsedDate = new Date(`${paymentDate}T00:00:00Z`);
    const dateLabel = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsedDate);
    const dayButton = calendar.getByRole('button', { name: new RegExp(dateLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), }).first();
    if (await dayButton.count() !== 1) {
      throw new Error(`Tanggal pembayaran ${paymentDate} tidak tersedia pada kalender buyer.`);
    }
    await dayButton.click();
    const selectedDate = normalizeUiText(await dateInput.inputValue().catch(() => ''));
    if (!selectedDate) {
      throw new Error('Tanggal pembayaran di luar sistem belum terisi.');
    }
    await captureGuideStep(this.page, {
      instruction: `Tanggal bukti pembayaran QA ${selectedDate} terisi`,
      action: 'Validasi',
      expected: 'Tanggal pembayaran terpilih sebelum pengajuan.',
    });

    const fileInput = buyer.locator('input[type="file"]').first();
    await fileInput.setInputFiles(documentPath);
    await buyer.getByText(path.basename(documentPath), { exact: false }).waitFor({
      state: 'visible',
      timeout: 120000,
    });
    await captureGuideStep(this.page, {
      instruction: 'Bukti pembayaran QA datatest.pdf terunggah',
      action: 'Validasi',
      expected: 'File bukti pengujian tampil pada formulir.',
    });

    const approvals = [
      'Nilai pembayaran di luar sistem yang saya ajukan sudah sesuai dengan jumlah yang telah dibayar kepada penyedia.',
      'Saya bertanggung jawab atas proses dan dokumentasi pengadaan ini sesuai dengan aturan PBJ.',
      'Saya bertanggung jawab atas pelaporan, pemungutan, serta pembayaran atas seluruh Pajak yang dikenakan.',
      'Saya mengerti bahwa setelah pengajuan ini data tidak dapat diubah.',
    ];
    for (const label of approvals) {
      const checkbox = buyer.getByRole('checkbox', { name: new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') });
      if (await checkbox.count() !== 1) {
        throw new Error(`Persetujuan pembayaran tidak ditemukan: ${label}`);
      }
      await checkbox.check();
    }
    const submit = buyer.getByRole('button', {
      name: 'Ajukan',
      exact: true
    });
    await submit.waitFor({
      state: 'visible',
      timeout: 30000
    });
    // The filename appears before upload/form validation has settled.
    // Wait for the real enabled state instead of sampling it immediately.
    try {
      await this.waitForEnabled(submit, 120000);
    } catch {
      throw new Error('Tombol Ajukan bukti pembayaran tetap disabled setelah seluruh data diisi.');
    }
    await captureGuideStep(this.page, {
      instruction: 'Ajukan konfirmasi pembayaran QA setelah seluruh data terisi',
      action: 'Klik',
      expected: 'Pengajuan diterima dan menunggu persetujuan penyedia.',
    });
    await this.page.evaluate(() => {
      window.__spseExternalPaymentResult = null;
      window.addEventListener('message', (event) => {
        if (event.data?.type === 'POS_SUBMIT_SUCCESS' || event.data?.type === 'POS_SUBMIT_ERROR') {
          window.__spseExternalPaymentResult = event.data.type;
        }
      }, { once: false });
    });
    const mutationResponsePromise = this.page.waitForResponse((response) => (
      response.request().method() === 'POST'
      && response.url() === `${this.buyerOrigin}/graphql`
      && /proposePaymentOutsideSystem/i.test(response.request().postData() || '')
    ), { timeout: 120000 }).catch(() => null);
    await submit.click();
    const mutationResponse = await mutationResponsePromise;
    const mutationBody = await mutationResponse?.json().catch(() => null);
    const mutationSuccess = mutationBody?.data?.proposePaymentOutsideSystem?.isSuccess === true;
    await this.page.waitForFunction(() => (
      window.__spseExternalPaymentResult === 'POS_SUBMIT_SUCCESS'
      || window.__spseExternalPaymentResult === 'POS_SUBMIT_ERROR'
    ), { timeout: mutationSuccess ? 15000 : 120000 }).catch(() => null);
    const result = await this.page.evaluate(() => window.__spseExternalPaymentResult);
    let serverStatusConfirmed = null;
    if (!mutationSuccess && result !== 'POS_SUBMIT_SUCCESS') {
      // Navigation back to SPSE can destroy the iframe response body and the
      // transient window message. Confirm the server state before reporting a
      // failure; never resubmit a payment solely because that signal was lost.
      if (mutationResponse?.status() === 200 && this.eKontrakUrl) {
        for (let attempt = 0; attempt < 15; attempt++) {
          await this.page.goto(this.eKontrakUrl, { waitUntil: 'domcontentloaded' });
          const current = await this.inspectEkontrakStatus();
          if (/^(Menunggu|Selesai)$/i.test(current.text)) {
            serverStatusConfirmed = current;
            break;
          }
          await this.page.waitForTimeout(2000);
        }
      }
      if (!serverStatusConfirmed) {
        throw new Error('Pengajuan bukti pembayaran belum terverifikasi dari respons atau status server; jangan kirim ulang sebelum pemeriksaan read-only.');
      }
    }
    return {
      saved: true,
      document: documentPath,
      paymentDate,
      selectedDate,
      approvals,
      message: result,
      mutationSuccess,
      mutationResponse: buildHttpMutationEvidence(mutationResponse),
      mutationBody,
      serverStatusConfirmed,
    };
  }

  async waitForEnabled(locator, timeout) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const enabled = await locator.evaluate((element) => (
        !element.hasAttribute('disabled') && !element.disabled
      )).catch(() => false);
      if (enabled) return;
      await this.page.waitForTimeout(250);
    }
    throw new Error('Tombol konfirmasi Pembayaran di Luar Sistem tetap disabled.');
  }

  async waitForPaymentCompletion(initialBuyerUrl, timeout) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const buyerFrame = this.page.frames().find((candidate) => (
        candidate.url().startsWith(`${this.buyerOrigin}/payment/pos`)
      ));
      const outerPath = new URL(this.page.url()).pathname;
      if (this.eKontrakUrl && outerPath === new URL(this.eKontrakUrl).pathname) return;
      if (outerPath.includes('/spse/sppbj-pl/listSppbjPl')
        || outerPath.includes('/spse/sppbj-pl/listsppbjpl')) return;
      if (this.page.frames().some((frame) => {
        const pathname = new URL(frame.url()).pathname;
        return pathname.includes('/spse/sppbj-pl/listSppbjPl')
          || pathname.includes('/spse/sppbj-pl/listsppbjpl');
      })) return;
      if (await this.page.evaluate(() => window.__spseExternalPaymentResult === 'POS_SUBMIT_SUCCESS')) return;
      if (buyerFrame && buyerFrame.url() !== initialBuyerUrl
        && !buyerFrame.url().includes('/payment/pos')) return;
      await this.page.waitForTimeout(500);
    }
    throw new Error('Konfirmasi Pembayaran di Luar Sistem tidak selesai dalam batas waktu.');
  }

  async inspectEkontrakStatus() {
    const row = this.page.locator('tr').filter({ has: this.page.locator(`a[href*="${this.sppbjId}"]`), }).first();
    const status = row.locator('#pilihStatus').first();
    const statusCell = row.locator('td').nth(8);
    const hasControl = await status.count() > 0;
    return {
      url: this.page.url(),
      text: hasControl
        ? normalizeUiText(await status.innerText())
        : normalizeUiText(await statusCell.innerText()),
      href: hasControl ? await status.getAttribute('href') : null,
      className: hasControl ? await status.getAttribute('class') : null,
      renderedAs: hasControl ? 'control' : 'plain-cell',
      controls: await row.locator('a').evaluateAll((links) => links.map((link) => ({
        text: (link.textContent || '').replace(/\s+/g, ' ').trim(),
        href: link.getAttribute('href'),
        className: link.className || null,
      }))),
    };
  }
}
