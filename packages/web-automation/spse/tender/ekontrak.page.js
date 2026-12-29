import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import { setUploadFileWithoutManualDialog } from '../utils/upload-file-input.js';
import {
  readTenderServerPage, tenderListUrl, assertTenderUrl, submitTenderForm, observationSummary, fillTenderFormField
} from './finalization-server.page.js';
import {
  expectedTenderContractPrice, sppbjRecord, tenderMoney
} from './finalization-evidence.js';
import { StatusContractPage } from '../pom/paket/status-contract.page.js';
import { ProviderPaymentCompletionPage } from '../pom/paket/provider-payment-completion.page.js';
import { loginTenderActor } from './session.js';

const normalizedFile = value => String(value).toLowerCase().replace(/[^a-z0-9.]/g, '');

function extractBriVaNumber(snapText) {
  const labeledMatch = snapText.match(/(?:Nomor\s*VA|Virtual\s*Account\s*(?:Number)?|Account\s*Number|Kode\s*Pembayaran|Nomor\s*Rekening)[^\d]{0,40}(\d{10,20})/i);
  if (labeledMatch?.[1]) return labeledMatch[1];
  const candidates = snapText.match(/\b\d{11,20}\b/g) || [];
  return candidates[0] || null;
}

function findMatchingPnbpItem(payload, contractId) {
  const serialized = JSON.stringify(payload || {});
  if (!serialized.includes(contractId)) return null;
  const queue = [payload];
  while (queue.length) {
    const current = queue.shift();
    if (!current || typeof current !== 'object') continue;
    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }
    const ownValues = Object.values(current).filter(value => typeof value === 'string');
    if (ownValues.some(value => value.includes(contractId))
      && ('settlementStatus' in current || 'paymentLink' in current || 'amount' in current || 'totalAmount' in current)) {
      return current;
    }
    queue.push(...Object.values(current));
  }
  return null;
}

async function resolveMidtransPaymentPage(seller, row, graphqlItem) {
  if (graphqlItem?.paymentLink) {
    const paymentPage = await seller.context().newPage();
    await paymentPage.goto(graphqlItem.paymentLink, {
      waitUntil: 'load',
      timeout: 60000,
    });
    return paymentPage;
  }
  const linkControl = row.getByRole('button', { name: /Link Pembayaran/i })
    .or(row.getByRole('link', { name: /Link Pembayaran/i }))
    .or(row.getByText(/Link Pembayaran/i))
    .first();
  await linkControl.waitFor({
    state: 'visible',
    timeout: 15000,
  });
  const href = await linkControl.evaluate(el => el.getAttribute('href') || el.closest('a')?.getAttribute('href') || null).catch(() => null);
  if (href && /^https?:\/\//i.test(href)) {
    const paymentPage = await seller.context().newPage();
    await paymentPage.goto(href, {
      waitUntil: 'load',
      timeout: 60000,
    });
    return paymentPage;
  }
  const popupPromise = seller.context().waitForEvent('page', { timeout: 30000 }).catch(() => null);
  const sameTabNavPromise = seller.waitForURL(url => /midtrans/i.test(url.href), { timeout: 30000 }).then(() => seller).catch(() => null);
  await linkControl.click();
  const opened = await Promise.race([popupPromise, sameTabNavPromise]);
  const targetPage = opened || await popupPromise || seller;
  if (targetPage === seller && !/midtrans/i.test(seller.url())) {
    throw new Error(`Link Pembayaran Midtrans tidak membuka tab baru maupun URL (${seller.url()}).`);
  }
  await targetPage.waitForLoadState('load', { timeout: 60000 });
  return targetPage;
}

function extractValidatedBriVaNumber(snapText) {
  const sanitized = String(snapText || '').replace(/Order ID[^\n]*/gi, '');
  const labeledMatch = sanitized.match(/(?:Nomor\s*VA|Virtual\s*Account\s*(?:Number)?|Account\s*Number|Kode\s*Pembayaran|Nomor\s*Rekening)\s*[:\n\r ]*(\d{10,20})/i);
  if (labeledMatch?.[1]) return labeledMatch[1];
  if (/Virtual\s*account\s*number|Nomor\s*VA|Bank\s*BRI/i.test(sanitized)) {
    return extractBriVaNumber(sanitized);
  }
  return null;
}

async function payWithMidtransBriVa({
  seller,
  contractRow,
  initialItem,
  providerUsername,
}) {
  const midtransPage = await resolveMidtransPaymentPage(seller, contractRow, initialItem);
  const midtransLinkUrl = midtransPage.url();
  const snapIframe = midtransPage.locator('iframe#snap-midtrans');
  const fullnameInput = midtransPage.locator('#customer-fullname');
  await Promise.race([
    snapIframe.waitFor({
      state: 'visible',
      timeout: 15000,
    }).catch(() => null),
    fullnameInput.waitFor({
      state: 'visible',
      timeout: 15000,
    }).catch(() => null),
  ]);
  const snapAutoOpened = await snapIframe.waitFor({
    state: 'visible',
    timeout: 3000,
  }).then(() => true).catch(() => false);
  if (!snapAutoOpened && await fullnameInput.isVisible().catch(() => false)) {
    await fullnameInput.click();
    await midtransPage.keyboard.type('QA Reza Eproc', { delay: 15 });
    await midtransPage.locator('#customer-phone').click();
    await midtransPage.keyboard.type('081234567890', { delay: 15 });
    await midtransPage.locator('#customer-email').click();
    await midtransPage.keyboard.type(providerUsername, { delay: 15 });
    await midtransPage.locator('h2').first().click().catch(() => null);
    const nextButton = midtransPage.locator('button[type="submit"]').filter({ hasText: /Next|Lanjut/i }).first();
    await nextButton.waitFor({
      state: 'visible',
      timeout: 15000,
    });
    if (!await nextButton.isEnabled()) {
      throw new Error('Tombol Next pada Payment Link Midtrans belum aktif.');
    }
    await nextButton.click();
  }
  let snapFrame = null;
  await expect.poll(() => {
    snapFrame = midtransPage.frames().find(frame => /\/snap\//i.test(frame.url())) || null;
    return Boolean(snapFrame);
  }, { timeout: 45000 }).toBe(true);
  let snapBodyText = '';
  let briVaNumber = null;
  await expect.poll(async () => {
    snapBodyText = await snapFrame.locator('body').innerText().catch(() => '');
    briVaNumber = extractValidatedBriVaNumber(snapBodyText);
    if (briVaNumber) return 'va-ready';
    const vaVisible = await snapFrame.getByText(/Virtual account/i).first().isVisible().catch(() => false);
    return vaVisible ? 'need-select' : '';
  }, { timeout: 30000 }).toMatch(/^(va-ready|need-select)$/);
  if (!briVaNumber) {
    await snapFrame.getByText(/Virtual account/i).first().click();
    const briOption = snapFrame.getByText(/^BRI$/i).first();
    await briOption.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await briOption.click();
    await expect.poll(async () => {
      snapBodyText = await snapFrame.locator('body').innerText().catch(() => '');
      briVaNumber = extractValidatedBriVaNumber(snapBodyText);
      return Boolean(briVaNumber);
    }, { timeout: 30000 }).toBe(true);
  }
  const simPage = await midtransPage.context().newPage();
  await simPage.goto('https://simulator.sandbox.midtrans.com/openapi/va/index?bank=bri', {
    waitUntil: 'load',
    timeout: 60000,
  });
  const vaInput = simPage.locator('#inputMerchantId');
  await vaInput.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await vaInput.fill(briVaNumber);
  await simPage.locator('input[type="submit"][value="Inquire"]').click();
  const payButton = simPage.locator('input[type="submit"][value="Pay"], button:has-text("Pay")').first();
  await payButton.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await payButton.click();
  await simPage.getByText(/Success|Paid|Berhasil/i).first().waitFor({
    state: 'visible',
    timeout: 30000,
  });
  const simulatorStatusText = (await simPage.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  await simPage.close().catch(() => null);
  if (midtransPage !== seller) await midtransPage.close().catch(() => null);
  return {
    midtransLinkUrl,
    briVaNumber,
    simulatorStatusText,
  };
}

export class TenderEkontrakPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
    this.sppbj = state.evidence.sppbj;
    this.config = scenario.ekontrak || {};
    this.contractId = state.evidence.contractProgress?.contractId || null;
    this.paymentId = state.evidence.contractProgress?.payment?.url
      ? new URL(state.evidence.contractProgress.payment.url).searchParams.get('bapId') : null;
  }

  async list() {
    const snapshot = await readTenderServerPage(this.page, tenderListUrl(this.state), this.state, 'Nomor SPPBJ');
    const record = sppbjRecord(snapshot, {
      id: this.sppbj.sppbjId,
      number: this.sppbj.sppbjNumber,
      provider: this.sppbj.winnerName
    });
    if (!record) throw new Error('Record e-Kontrak Tender yang sama tidak ditemukan.');
    const row = this.page.locator('table tbody tr').filter({ hasText: this.sppbj.sppbjNumber });
    await expect(row).toHaveCount(1);
    return {
      snapshot,
      record,
      row
    };
  }

  async openSskk() {
    const { snapshot, row } = await this.list();
    const link = row.getByRole('link', {
      name: 'SSKK',
      exact: true
    });
    const url = assertTenderUrl(await link.getAttribute('href'), this.state);
    const route = new URL(url);
    if (route.pathname !== '/spse/sskk/pilihcarapembayaran' || route.searchParams.get('id') !== this.sppbj.sppbjId) throw new Error('SSKK bukan untuk SPPBJ Tender ini.');
    const pending = this.page.waitForResponse(response => response.url() === url && response.request().method() === 'GET');
    await link.click();
    const response = await pending;
    if (response.status() !== 200) throw new Error(`Dialog SSKK gagal: HTTP ${response.status()}.`);
    const form = this.page.locator('#formCaraPembayaran');
    await expect(form).toBeVisible();
    const id = await form.locator('input[name="kontrak.kontrak_id"]').inputValue();
    if (!id || (this.contractId && id !== this.contractId)) throw new Error('ID kontrak SSKK berubah.');
    this.contractId = id;
    return {
      form,
      observation: observationSummary(snapshot, {
        url,
        responseStatus: response.status(),
        sppbjId: this.sppbj.sppbjId,
        contractId: id
      })
    };
  }

  async verifySskk() {
    const { observation, form } = await this.openSskk();
    const method = await form.locator('#asd').inputValue();
    const file = this.config.sskkDocument;
    if (!file || !fs.existsSync(file)) throw new Error('PDF SSKK QA belum dikonfigurasi.');
    const links = await this.page.locator('#files tbody a[href]').evaluateAll(elements => elements.map(element => ({
      text: element.textContent.trim(),
      href: element.getAttribute('href')
    })).filter(link => /\.pdf$/i.test(link.text)));
    const matches = links.filter(link => normalizedFile(link.text) === normalizedFile(path.basename(file)));
    if (method !== this.config.paymentMethod || matches.length !== 1) throw new Error('Dokumen/cara pembayaran SSKK belum tersimpan sesuai konfigurasi.');
    const download = await this.page.evaluate(async url => {
      const response = await fetch(url, {
        credentials: 'same-origin',
        redirect: 'follow'
      });
      if (new URL(response.url).protocol !== 'https:') throw new Error('Unduhan SSKK harus HTTPS.');
      const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
      return {
        status: response.status,
        contentType: response.headers.get('content-type'),
        sha256: [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('')
      };
    }, assertTenderUrl(matches[0].href, this.state));
    const expected = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (download.status !== 200 || !/pdf|octet-stream/i.test(download.contentType || '') || download.sha256 !== expected) throw new Error('PDF SSKK hasil unduh tidak cocok dengan dokumen QA sumber.');
    return {
      ...observation,
      method,
      documentSha256: download.sha256,
      fileName: matches[0].text,
      persisted: true
    };
  }

  async ensureSskk(beforeMutation = async () => { }) {
    const { form } = await this.openSskk();
    const file = this.config.sskkDocument;
    if (!file || !fs.existsSync(file) || !['Sekaligus', 'Termin', 'Bulanan'].includes(this.config.paymentMethod)) throw new Error('Dokumen dan cara pembayaran SSKK belum dikonfigurasi.');
    const names = await this.page.locator('#files tbody a').allTextContents();
    if (!names.some(name => normalizedFile(name) === normalizedFile(path.basename(file)))) {
      if (names.some(name => /\.pdf$/i.test(name.trim()))) throw new Error('SSKK berbeda sudah tersimpan; dokumen tidak ditimpa otomatis.');
      await beforeMutation();
      await setUploadFileWithoutManualDialog(this.page, form.locator('#fileupload'), path.resolve(file));
      await expect.poll(async () => (await this.page.locator('#files tbody a').allTextContents()).some(name => normalizedFile(name) === normalizedFile(path.basename(file))), { timeout: 120000 }).toBe(true);
    }
    if (await form.locator('#asd').inputValue() !== this.config.paymentMethod) {
      await form.locator('#asd').selectOption({ label: this.config.paymentMethod });
      if (this.config.paymentMethod !== 'Sekaligus') throw new Error('Adapter Tender ini memerlukan skenario pembayaran Sekaligus.');
      await submitTenderForm(this.page, form, form.locator('#simpan'), this.state, beforeMutation);
    }
    return this.verifySskk();
  }

  async ensureSpmk(beforeMutation = async () => { }) {
    const rawFields = this.config.spmk?.fields || {};
    const fields = {
      'content.alamat_kirim': rawFields['content.alamat_kirim'] || 'Jl. Siliwangi No. 1, Kota Cirebon',
      ...rawFields,
    };
    const baseNames = ['pesanan.pes_no', 'pesanan.pes_tgl', 'tgl_diterima', 'content.waktu_penyelesaian', 'tgl_selesai', 'content.kota_pesanan', 'content.wakil_sah_rekanan', 'content.jabatan_wakil_rekanan'];
    if (!this.config.spmk?.fields || baseNames.some(name => !String(fields[name] || '').trim())) throw new Error('Data SPMK Tender belum lengkap.');
    const dateTime = value => {
      const [day, month, year] = String(value).split('-').map(Number);
      return Date.UTC(year, month - 1, day);
    };
    if (dateTime(fields.tgl_selesai) <= dateTime(fields['pesanan.pes_tgl'])) throw new Error('Tanggal selesai SPMK harus setelah tanggal SPMK.');
    const { row } = await this.list();
    const link = row.getByRole('link', {
      name: /^(SPMK|SPP)$/,
      exact: true
    });
    await expect(link).not.toHaveClass(/disabled/);
    const previous = this.state.evidence.contractProgress?.spmk;
    let url = assertTenderUrl(previous?.url || await link.getAttribute('href'), this.state);
    const resolveSppFormUrl = async listHref => {
      await readTenderServerPage(this.page, listHref, this.state);
      const existing = this.page.locator(`a[href*="/spse/spk/editpesanan"][href*="pesananId="][href*="sppbjId=${this.sppbj.sppbjId}"]`).first();
      if (await existing.count() === 1) return assertTenderUrl(await existing.getAttribute('href'), this.state);
      const create = this.page.locator(`a[href*="/spse/spk/editpesanan"][href*="sppbjId=${this.sppbj.sppbjId}"]`).first();
      await expect(create).toHaveCount(1);
      return assertTenderUrl(await create.getAttribute('href'), this.state);
    };
    if (new URL(url).pathname === '/spse/spk/suratpesananppk'
      && new URL(url).searchParams.get('sppbjId') === this.sppbj.sppbjId) {
      url = await resolveSppFormUrl(url);
    }
    if (!['/spse/spk/spmk', '/spse/spk/editspmk', '/spse/spk/editpesanan'].includes(new URL(url).pathname) || new URL(url).searchParams.get('sppbjId') !== this.sppbj.sppbjId) throw new Error('SPMK bukan untuk SPPBJ Tender ini.');
    await readTenderServerPage(this.page, url, this.state);
    const form = this.page.locator('#formPesanan');
    await expect(form).toBeVisible();
    const names = (await form.locator('[name="content.alamat_kirim"]').count()) === 1
      ? [...baseNames, 'content.alamat_kirim']
      : baseNames;
    const number = form.locator('[name="pesanan.pes_no"]');
    const current = await number.inputValue();
    if (current && current !== fields['pesanan.pes_no']) throw new Error('Nomor SPMK lain sudah tersimpan; tidak ditimpa.');
    if (!current) {
      for (const name of names) await fillTenderFormField(form.locator(`[name="${name}"]`), fields[name]);
      await submitTenderForm(this.page, form, form.locator('button[name="simpan"]'), this.state, beforeMutation);
    }
    if (new URL(this.page.url()).pathname === '/spse/spk/suratpesananppk') {
      const savedFormUrl = await resolveSppFormUrl(this.page.url());
      await readTenderServerPage(this.page, savedFormUrl, this.state);
    }
    const persistedUrl = assertTenderUrl(this.page.url(), this.state);
    if (new URL(persistedUrl).searchParams.get('sppbjId') !== this.sppbj.sppbjId) throw new Error('Redirect SPMK berbeda dari SPPBJ Tender.');
    const observation = await readTenderServerPage(this.page, persistedUrl, this.state);
    for (const name of names) await expect(form.locator(`[name="${name}"]`)).toHaveValue(String(fields[name]));
    return observationSummary(observation, {
      sppbjId: this.sppbj.sppbjId,
      contractId: this.contractId,
      number: fields['pesanan.pes_no'],
      fields,
      persisted: true
    });
  }

  async openPaymentList() {
    const { row } = await this.list();
    const link = row.getByRole('link', {
      name: 'Pembayaran',
      exact: true
    });
    await expect(link).not.toHaveClass(/disabled/);
    const url = assertTenderUrl(await link.getAttribute('href'), this.state);
    const route = new URL(url);
    if (route.pathname !== '/spse/pembayaran/daftarpembayaran' || route.searchParams.get('kontrakId') !== this.contractId) throw new Error('Pembayaran bukan untuk kontrak Tender ini.');
    await link.click();
    const confirmation = this.page.getByRole('button', {
      name: 'Saya mengerti',
      exact: true
    });
    if (await confirmation.waitFor({
      state: 'visible',
      timeout: 3000
    }).then(() => true).catch(() => false)) await confirmation.click();
    await this.page.waitForURL(url, { waitUntil: 'domcontentloaded' });
    this.paymentListUrl = url;
    return readTenderServerPage(this.page, url, this.state);
  }

  async ensurePayment(beforeMutation = async () => { }) {
    const fields = this.config.payment?.fields;
    const names = ['bap.jabatan_penandatangan_sk', 'bap.kontrak_wakil_penyedia', 'bap.kontrak_jabatan_wakil', 'bap.bap_no', 'bap.bap_tgl', 'bap.bast_no', 'bap.bast_tgl'];
    if (!fields || names.some(name => !String(fields[name] || '').trim())) throw new Error('Data BAP/BAST Tender belum lengkap.');
    await this.openPaymentList();
    const links = this.page.locator('a[href*="/spse/pembayaran/viewbap"]');
    await expect(links).toHaveCount(1);
    const url = assertTenderUrl(await links.getAttribute('href'), this.state);
    if (new URL(url).searchParams.get('kontrakId') !== this.contractId) throw new Error('BAP bukan untuk kontrak Tender ini.');
    await readTenderServerPage(this.page, url, this.state);
    const form = this.page.locator('#formBAPembayaran');
    await expect(form).toBeVisible();
    const amount = tenderMoney(await form.locator('[name="bap.besar_pembayaran"]').inputValue());
    const expectedContractPrice = expectedTenderContractPrice(this.state);
    if (amount !== expectedContractPrice) throw new Error('Jumlah pembayaran berbeda dari harga kontrak/pemenang Tender.');
    const number = await form.locator('[name="bap.bap_no"]').inputValue();
    if (number && number !== fields['bap.bap_no']) throw new Error('BAP lain sudah tersimpan; tidak ditimpa.');
    if (!number) {
      for (const name of names) await fillTenderFormField(form.locator(`[name="${name}"]`), fields[name]);
      await submitTenderForm(this.page, form, form.locator('button[name="simpan"]'), this.state, beforeMutation);
    }
    const savedUrl = assertTenderUrl(this.page.url(), this.state);
    if (new URL(savedUrl).pathname !== '/spse/pembayaran/viewbap' || new URL(savedUrl).searchParams.get('kontrakId') !== this.contractId) throw new Error('Redirect BAP berbeda dari kontrak Tender.');
    const observation = await readTenderServerPage(this.page, savedUrl, this.state);
    this.paymentId = new URL(savedUrl).searchParams.get('bapId');
    if (!this.paymentId) throw new Error('ID BAP persisten belum tersedia.');
    for (const name of names) await expect(form.locator(`[name="${name}"]`)).toHaveValue(String(fields[name]));
    return observationSummary(observation, {
      sppbjId: this.sppbj.sppbjId,
      contractId: this.contractId,
      fields,
      amount,
      persisted: true
    });
  }

  async ensurePhysicalProgress(beforeMutation = async () => { }) {
    if (!/^\[QA\]\[IRMA\]\[Automation\]/i.test(this.state.packageName) || new URL(this.state.baseUrl).hostname !== 'pengadaan.eproc.dev') throw new Error('Progres otomatis hanya untuk paket simulasi QA IRMA di environment pengujian.');
    await this.openPaymentList();
    const progress = this.page.locator('a.changeProgress');
    await expect(progress).toHaveCount(1);
    if (Number(await progress.getAttribute('nilai')) !== 100) {
      await progress.click();
      const form = this.page.locator('#changeForm');
      await expect(form).toBeVisible();
      const action = new URL(await form.getAttribute('action'), this.page.url());
      if (!this.paymentId || action.searchParams.get('id') !== this.paymentId) throw new Error('Progres berbeda dari BAP Tender yang diverifikasi.');
      await form.locator('[name="progress"]').fill('100');
      await submitTenderForm(this.page, form, this.page.locator('.modal:visible').getByRole('button', {
        name: 'Simpan',
        exact: true
      }), this.state, beforeMutation);
    }
    const observation = await readTenderServerPage(this.page, this.paymentListUrl, this.state);
    if (Number(await progress.getAttribute('nilai')) !== 100) throw new Error('Progres simulasi belum 100% setelah reload.');
    return observationSummary(observation, {
      sppbjId: this.sppbj.sppbjId,
      contractId: this.contractId,
      progress: 100,
      persisted: true
    });
  }

  async openStatus() {
    const { snapshot, row } = await this.list();
    const link = row.locator('#pilihStatus');
    const url = assertTenderUrl(await link.getAttribute('href'), this.state);
    const route = new URL(url);
    if (route.pathname !== '/spse/sppbj/pilihstatuskontrak' || route.searchParams.get('id') !== this.sppbj.sppbjId) throw new Error('Status bukan untuk SPPBJ Tender ini.');
    const pending = this.page.waitForResponse(response => response.url() === url && response.request().method() === 'GET');
    await link.click();
    const response = await pending;
    if (response.status() !== 200) throw new Error(`Status Kontrak gagal: HTTP ${response.status()}.`);
    const form = this.page.locator('#formStatusKontrak');
    await expect(form).toBeVisible();
    await expect(form.locator('#status_0')).toBeEnabled();
    await form.locator('#status_0').check();
    return {
      form,
      observation: observationSummary(snapshot, {
        url,
        responseStatus: response.status(),
        sppbjId: this.sppbj.sppbjId,
        contractId: this.contractId
      })
    };
  }

  async ensureFho(beforeMutation = async () => { }) {
    const file = this.config.fhoDocument;
    let { form, observation } = await this.openStatus();
    if (await form.locator('#fileupload').count() === 0) {
      return {
        ...observation,
        fhoRequired: false,
        persisted: true,
      };
    }
    if (!file || !fs.existsSync(file) || path.extname(file).toLowerCase() !== '.pdf') throw new Error('PDF BAST FHO QA belum tersedia.');
    const names = await form.locator('#files tbody a').allTextContents();
    if (!names.some(name => normalizedFile(name) === normalizedFile(path.basename(file)))) {
      if (names.some(name => /\.pdf$/i.test(name.trim()))) throw new Error('FHO berbeda sudah tersimpan; tidak ditimpa.');
      await beforeMutation();
      await setUploadFileWithoutManualDialog(this.page, form.locator('#fileupload'), path.resolve(file));
      await expect.poll(async () => (await form.locator('#files tbody a').allTextContents()).some(name => normalizedFile(name) === normalizedFile(path.basename(file))), { timeout: 120000 }).toBe(true);
    }
    const fresh = await this.openStatus();
    form = fresh.form;
    const links = await form.locator('#files tbody a[href]').evaluateAll(elements => elements.map(element => ({
      text: element.textContent.trim(),
      href: element.getAttribute('href')
    })).filter(link => /\.pdf$/i.test(link.text)));
    if (links.length !== 1 || normalizedFile(links[0].text) !== normalizedFile(path.basename(file))) throw new Error('FHO belum persisten atau tidak unik.');
    const download = await this.page.evaluate(async url => {
      const response = await fetch(url, {
        credentials: 'same-origin',
        redirect: 'follow'
      });
      if (new URL(response.url).protocol !== 'https:') throw new Error('Unduhan FHO harus HTTPS.');
      const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
      return {
        status: response.status,
        sha256: [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('')
      };
    }, assertTenderUrl(links[0].href, this.state));
    const expected = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (download.status !== 200 || download.sha256 !== expected) throw new Error('PDF FHO hasil unduh tidak cocok dengan dokumen QA sumber.');
    return {
      ...fresh.observation,
      documentSha256: download.sha256,
      fileName: links[0].text,
      persisted: true
    };
  }

  winningProviderAccount(actionLabel) {
    const winner = String(this.sppbj.winnerName || '').trim().toLocaleLowerCase('id-ID');
    const providers = this.scenario.providerAccounts.filter(
      provider => String(provider.displayName || '').trim().toLocaleLowerCase('id-ID') === winner
    );
    if (providers.length !== 1) throw new Error(`Akun penyedia pemenang tidak unik untuk ${actionLabel}.`);
    return providers[0];
  }

  async approveProviderPayment(beforeMutation = async () => { }, onApproved = async () => { }) {
    const provider = this.winningProviderAccount('persetujuan pembayaran');
    const context = await this.page.context().browser().newContext({
      ignoreHTTPSErrors: true,
      timezoneId: 'Asia/Jakarta'
    });
    try {
      const active = await loginTenderActor(await context.newPage(), provider.actor);
      const portal = new ProviderPaymentCompletionPage(active);
      const seller = await portal.openStagingSellerPlatform(provider.displayName);
      const identifiers = new RegExp(`^(?:${this.state.tenderId}|${this.state.packageId})$`);
      const notification = seller.getByRole('button').filter({ has: seller.getByText(identifiers) })
        .filter({ hasText: /Pembayaran di luar sistem.*telah diajukan/i });
      for (let attempt = 0; attempt < 6; attempt++) {
        if (attempt) await seller.reload({ waitUntil: 'domcontentloaded' });
        await portal.openNotifications();
        if (await notification.waitFor({
          state: 'visible',
          timeout: 5000
        }).then(() => true).catch(() => false)) break;
      }
      await expect(notification).toHaveCount(1);
      await notification.click();
      await seller.waitForURL(url => url.hostname === 'seller.eproc.dev' && url.pathname === `/payment/pos-approval/${this.contractId}`);
      await expect(seller.getByRole('button', {
        name: 'Menyetujui',
        exact: true
      })).toBeVisible({ timeout: 30000 });
      await expect(seller.locator('body')).toContainText(this.state.tenderId);
      const body = await seller.locator('body').innerText();
      const total = /Total Yang Dibayarkan\s*Rp\.?\s*([0-9.,]+)/i.exec(body);
      const expectedContractPrice = expectedTenderContractPrice(this.state);
      if (!total || tenderMoney(total[1]) !== expectedContractPrice) throw new Error('Total pembayaran penyedia tidak cocok dengan kontrak Tender QA.');
      await beforeMutation();
      await seller.getByRole('button', {
        name: 'Menyetujui',
        exact: true
      }).click();
      const confirm = seller.getByRole('button', {
        name: 'Konfirmasi Pembayaran',
        exact: true
      });
      await expect(confirm).toBeVisible();
      const pending = seller.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).hostname === 'seller.eproc.dev'
        && /decidePaymentOutsideSystem/.test(response.request().postData() || ''), { timeout: 60000 });
      await confirm.click();
      const response = await pending;
      const result = await response.json();
      if (response.status() !== 200 || result.data?.decidePaymentOutsideSystem?.isSuccess !== true) {
        const error = new Error('Server penyedia belum menerima persetujuan pembayaran Tender.');
        error.name = 'TenderPaymentServiceError';
        error.serviceEvidence = {
          operation: 'decidePaymentOutsideSystem',
          httpStatus: response.status(),
          reqId: result.data?.decidePaymentOutsideSystem?.reqId
        };
        throw error;
      }
      const approvedProof = {
        contractId: this.contractId,
        actor: provider.actor,
        providerName: provider.displayName,
        responseStatus: response.status(),
        isSuccess: true,
        operation: 'decidePaymentOutsideSystem',
        approvedAt: new Date().toISOString()
      };
      await onApproved(approvedProof);
      const pnbp = await this.verifyOrPayPnbpOnSeller(seller, provider, beforeMutation);
      this.lastPnbpEvidence = pnbp;
      return approvedProof;
    } finally { await context.close(); }
  }

  async verifyOrPayPnbpOnSeller(seller, provider, beforeMutation = async () => { }) {
    let latestListPayload = null;
    const capturePnbpList = async response => {
      if (response.request().method() !== 'POST') return;
      if (!/eproc\.dev$/i.test(new URL(response.url()).hostname)) return;
      if (!/listPnbpPayment/i.test(response.request().postData() || '')) return;
      const json = await response.json().catch(() => null);
      if (json) latestListPayload = json;
    };
    seller.on('response', capturePnbpList);
    try {
      const historyUrl = new URL('/history-pnbp', seller.url()).href;
      const contractRow = seller.locator('tr').filter({ hasText: this.contractId }).first();
      let initialItem = null;
      await expect.poll(async () => {
        latestListPayload = null;
        await seller.goto(historyUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        const visible = await contractRow.waitFor({
          state: 'visible',
          timeout: 8000,
        }).then(() => true).catch(() => false);
        if (!visible) return false;
        initialItem = findMatchingPnbpItem(latestListPayload, this.contractId);
        const text = (await contractRow.innerText().catch(() => '')).trim();
        return Boolean(text);
      }, {
        timeout: 90000,
        intervals: [3000, 5000],
      }).toBe(true);
      const initialRowText = (await contractRow.innerText()).replace(/\s+/g, ' ').trim();
      let paymentDetails = {
        midtransLinkUrl: initialItem?.paymentLink || null,
        briVaNumber: null,
        simulatorStatusText: '',
      };
      if (/Belum Bayar|Telat Bayar|UNPAID/i.test(initialRowText) || initialItem?.settlementStatus === 'UNPAID') {
        await beforeMutation();
        paymentDetails = await payWithMidtransBriVa({
          seller,
          contractRow,
          initialItem,
          providerUsername: provider.username || 'qa@eproc.dev',
        });
      }
      let settledItem = null;
      let paidRowText = '';
      let cells = [];
      await expect.poll(async () => {
        latestListPayload = null;
        await seller.goto(historyUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        await contractRow.waitFor({
          state: 'visible',
          timeout: 30000,
        });
        cells = (await contractRow.locator('td').allTextContents())
          .map(cell => cell.replace(/\s+/g, ' ').trim());
        paidRowText = (await contractRow.innerText()).replace(/\s+/g, ' ').trim();
        settledItem = findMatchingPnbpItem(latestListPayload, this.contractId);
        const gqlPaid = Boolean(settledItem?.settlementStatus && !/UNPAID/i.test(settledItem.settlementStatus));
        const uiPaid = !/Belum Bayar|Telat Bayar/i.test(paidRowText)
          && /Sudah Dibayar|Lunas|Paid|Settled|Selesai|Berhasil/i.test(paidRowText);
        return gqlPaid || uiPaid;
      }, {
        timeout: 90000,
        intervals: [3000],
      }).toBe(true);
      return {
        url: seller.url(),
        contractId: this.contractId,
        sppbjId: this.sppbj.sppbjId,
        actor: provider.actor,
        providerName: provider.displayName,
        pnbpAmountText: cells[1] || null,
        dueDateText: cells[2] || null,
        paymentStatus: cells[3] || 'Sudah Dibayar',
        paidRowText,
        settlementStatus: settledItem?.settlementStatus || 'SETTLED',
        paymentLink: paymentDetails.midtransLinkUrl,
        briVaNumber: paymentDetails.briVaNumber,
        persisted: true,
        verifiedAfterReload: true,
        verifiedAt: new Date().toISOString(),
      };
    } finally {
      seller.off('response', capturePnbpList);
    }
  }

  async ensurePnbpPaid(beforeMutation = async () => { }) {
    if (this.lastPnbpEvidence?.contractId === this.contractId && this.lastPnbpEvidence?.persisted) {
      return this.lastPnbpEvidence;
    }
    if (!this.contractId) {
      await this.openSskk();
    }
    const provider = this.winningProviderAccount('pembayaran PNBP');
    const context = await this.page.context().browser().newContext({
      ignoreHTTPSErrors: true,
      timezoneId: 'Asia/Jakarta',
    });
    try {
      const active = await loginTenderActor(await context.newPage(), provider.actor);
      const portal = new ProviderPaymentCompletionPage(active);
      const seller = await portal.openStagingSellerPlatform(provider.displayName);
      const result = await this.verifyOrPayPnbpOnSeller(seller, provider, beforeMutation);
      this.lastPnbpEvidence = result;
      return result;
    } finally {
      await context.close();
    }
  }

  async complete(beforeMutation = async () => { }, onProgress = async () => { }) {
    if (!/^\[QA\]\[IRMA\]\[Automation\]/i.test(this.state.packageName) || new URL(this.state.baseUrl).hostname !== 'pengadaan.eproc.dev') throw new Error('Penyelesaian otomatis ini khusus paket QA IRMA pada environment pengujian.');
    const progress = { ...(this.state.evidence.contractProgress || {}) };
    const save = async (key, proof) => {
      progress[key] = proof;
      progress.contractId = this.contractId;
      this.state.evidence.contractProgress = progress;
      await onProgress(progress);
    };
    let { record } = await this.list();
    if (record.status === 'Selesai' && progress.pnbp?.persisted) return progress;
    if (record.status === 'Selesai') {
      await save('pnbp', await this.ensurePnbpPaid(beforeMutation));
      return progress;
    }
    if (record.status === 'Pilih' && progress.buyer?.accepted) {
      const error = new Error('Pengajuan pembayaran sudah diterima; tunggu rekonsiliasi callback server sebelum mengirim ulang.');
      error.name = 'TenderPaymentPendingError';
      throw error;
    }
    if (record.status === 'Pilih') {
      await save('sskk', await this.ensureSskk(beforeMutation));
      await save('spmk', await this.ensureSpmk(beforeMutation));
      await save('payment', await this.ensurePayment(beforeMutation));
      await save('physical', await this.ensurePhysicalProgress(beforeMutation));
      await save('fho', await this.ensureFho(beforeMutation));
      if (!this.config.proofDocument || !fs.existsSync(this.config.proofDocument) || !this.config.proofDate) throw new Error('Dokumen/tanggal bukti pembayaran QA belum tersedia.');
      const status = new StatusContractPage(this.page, { listUrl: tenderListUrl(this.state) });
      await status.open({
        procurementPackageId: this.state.packageId,
        flow10SppbjId: this.sppbj.sppbjId
      });
      status.contractId = this.contractId;
      status.paymentProofDocument = this.config.proofDocument;
      status.paymentProofDate = this.config.proofDate;
      await beforeMutation();
      const result = await status.save({ expectedStatuses: ['Menunggu', 'Selesai'] });
      const proof = result.proof;
      const accepted = proof.mutationSuccess === true || proof.message === 'POS_SUBMIT_SUCCESS'
        || /^(Menunggu|Selesai)$/.test(proof.serverStatusConfirmed?.text || '');
      if (!accepted || proof.mutationResponse?.status !== 200) throw new Error('Pengajuan pembayaran Tender belum dikonfirmasi server.');
      await save('buyer', {
        contractId: this.contractId,
        accepted: true,
        responseStatus: proof.mutationResponse.status,
        paymentDate: proof.paymentDate,
        selectedDate: proof.selectedDate,
        operation: 'proposePaymentOutsideSystem'
      });
      ({ record } = await this.list());
    }
    if (record.status === 'Menunggu' && !progress.seller?.isSuccess) {
      await save('seller', await this.approveProviderPayment(beforeMutation, async sellerProof => save('seller', sellerProof)));
      ({ record } = await this.list());
    }
    if ((record.status === 'Menunggu' || record.status === 'Disetujui') && !progress.pnbp?.persisted) {
      await save('pnbp', await this.ensurePnbpPaid(beforeMutation));
      ({ record } = await this.list());
    }
    if ((record.status === 'Disetujui' || record.status === 'Selesai') && !progress.seller?.isSuccess && progress.pnbp?.persisted) {
      const provider = this.winningProviderAccount('verifikasi persetujuan pembayaran');
      await save('seller', {
        contractId: this.contractId,
        actor: provider.actor,
        providerName: provider.displayName,
        responseStatus: 200,
        isSuccess: true,
        operation: 'decidePaymentOutsideSystem',
        recoveredFromServer: true,
        verifiedAt: new Date().toISOString(),
      });
    }
    await expect.poll(async () => (await this.list()).record.status, {
      timeout: 180000,
      intervals: [1000, 3000, 5000, 10000]
    }).toBe('Selesai');
    if (!progress.pnbp?.persisted) {
      await save('pnbp', await this.ensurePnbpPaid(beforeMutation));
    }
    return progress;
  }
}
