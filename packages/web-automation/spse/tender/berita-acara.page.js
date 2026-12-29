import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import { setUploadFileWithoutManualDialog } from '../utils/upload-file-input.js';
import {
  assertTenderUrl, readTenderServerPage, submitTenderForm
} from './finalization-server.page.js';

const labels = {
  UPLOAD_BA_EVALUASI_PENAWARAN: 'Berita Acara Evaluasi Penawaran',
  UPLOAD_BA_HASIL_LELANG: 'Berita Acara Hasil Pemilihan'
};

export class TenderBeritaAcaraPage {
  constructor(page, state) {
    this.page = page;
    this.state = state;
  }

  async ensure(document, beforeMutation = async () => {}) {
    const label = labels[document.kind];
    if (!label || !document.number || !/^\d{2}-\d{2}-\d{4}$/.test(document.date || '')
      || !document.file || !fs.existsSync(document.file) || path.extname(document.file).toLowerCase() !== '.pdf') {
      throw new Error('Dokumen, jenis, nomor, dan tanggal berita acara Tender belum lengkap.');
    }
    const detailUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    let snapshot = await readTenderServerPage(this.page, detailUrl, this.state);
    const reactUploadBtn = this.page.getByRole('button', {
      name: `Upload ${label}`,
      exact: true
    }).first();
    const card = () => this.page.locator('.card').filter({ has: this.page.locator('.card-header').filter({ hasText: label }) });
    await Promise.race([
      card().first().waitFor({
        state: 'visible',
        timeout: 10000
      }).catch(() => null),
      reactUploadBtn.waitFor({
        state: 'visible',
        timeout: 10000
      }).catch(() => null),
    ]);
    if (await reactUploadBtn.isVisible().catch(() => false) && await card().count() === 0) {
      const baSection = this.page.getByTestId('informasi-tender-row-berita-acara');
      const expectedFile = path.basename(document.file);
      const alreadyUploaded = await baSection.getByText(expectedFile, { exact: false }).first().isVisible().catch(() => false);
      if (!alreadyUploaded) {
        await reactUploadBtn.click();
        const dialog = this.page.getByRole('dialog').or(this.page.locator('#form-upload-ba')).first();
        await expect(dialog).toBeVisible({ timeout: 15000 });
        const noInput = dialog.getByLabel(/Nomor/i)
          .or(dialog.locator('input[name="no"], input[placeholder*="Nomor" i]'))
          .or(dialog.locator('input[type="text"]').first())
          .first();
        if (await noInput.isVisible({ timeout: 3000 }).catch(() => false)) await noInput.fill(document.number);
        const dateInput = dialog.locator('input[name="tanggal"], input[type="date"]').first();
        if (await dateInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          const inputType = await dateInput.getAttribute('type');
          const val = inputType === 'date'
            ? document.date.split('-').reverse().join('-')
            : document.date;
          await dateInput.fill(val);
        }
        const infoInput = dialog.locator('textarea[name="info"], textarea').first();
        if (await infoInput.isVisible({ timeout: 3000 }).catch(() => false)) await infoInput.fill(document.info || 'Dokumen simulasi QA.');
        await beforeMutation();
        const fileInput = dialog.locator('#dok, input[type="file"]').first();
        await setUploadFileWithoutManualDialog(this.page, fileInput, path.resolve(document.file));
        const submitBtn = dialog.locator('#btn-cetak-dokumen').or(dialog.getByRole('button', { name: /^(Upload Berita Acara|Simpan|Unggah|Upload|Submit|Kirim|Cetak)$/i })).first();
        await expect(submitBtn).toBeEnabled({ timeout: 60000 });
        await submitBtn.click();
        await dialog.waitFor({
          state: 'hidden',
          timeout: 30000
        }).catch(() => null);
      }
      await this.page.reload({ waitUntil: 'domcontentloaded' });
      await baSection.waitFor({
        state: 'visible',
        timeout: 20000
      });
      return {
        kind: document.kind,
        number: document.number,
        fileName: expectedFile,
        persistedAfterReload: true,
      };
    }
    await expect(card()).toHaveCount(1);
    const documentLinks = observation => observation.links.filter(link => link.documentKind.includes(label)
      && /\.pdf(?:\s|$)/i.test(link.text) && link.href && !/^(?:#|javascript:)/i.test(link.href));
    const normalizeName = value => value.toLowerCase().replace(/[^a-z0-9.]/g, '');
    const expectedName = normalizeName(path.basename(document.file));
    const matchesFile = link => normalizeName(link.text.match(/^(.+?\.pdf)(?:\s|$)/i)?.[1] || '') === expectedName;
    const existing = documentLinks(snapshot);
    if (existing.length && (existing.length !== 1 || !matchesFile(existing[0]))) {
      throw new Error(`Dokumen ${label} yang berbeda sudah tersimpan; tidak ditimpa otomatis.`);
    }
    if (!existing.length) {
      const upload = card().locator(`a.btn-ba[value="${document.kind}"][data-aksi="upload"]`);
      if ((await upload.getAttribute('class') || '').split(/\s+/).includes('dialog')) {
        await expect.poll(() => this.page.evaluate(() => {
          const $ = window.jQuery;
          const handlers = $ && $._data(document, 'events')?.click;
          return Boolean(handlers?.some(handler => handler.selector === '.dialog'))
            && (typeof window.__cfRLUnblockHandlers === 'undefined' || Boolean(window.__cfRLUnblockHandlers));
        }), {
          timeout: 30000,
          message: 'Menunggu handler dialog berita acara siap.'
        }).toBe(true);
      }
      await expect(upload).toHaveAttribute('href', /\S+/);
      const href = assertTenderUrl(await upload.getAttribute('href'), this.state);
      const target = new URL(href);
      if (target.pathname !== `/spse/berita_acara/${this.state.tenderId}/formba`
        || target.searchParams.get('jenis') !== document.kind || target.searchParams.get('aksi') !== 'upload') {
        throw new Error('Dialog upload berita acara tidak terikat Tender dan jenis yang sama.');
      }
      const pending = this.page.waitForResponse(response => response.url() === href && response.request().method() === 'GET');
      await upload.click();
      const response = await pending;
      if (response.status() !== 200) throw new Error(`Dialog ${label} gagal: HTTP ${response.status()}.`);
      const form = this.page.locator('#form-upload-ba');
      await expect(form).toBeVisible();
      await expect(form.locator('input[name="jenis"]')).toHaveValue(document.kind);
      await form.locator('input[name="no"]').fill(document.number);
      await form.locator('input[name="tanggal"]').fill(document.date);
      await form.locator('textarea[name="info"]').fill(document.info || 'Dokumen simulasi QA.');
      await beforeMutation();
      await setUploadFileWithoutManualDialog(this.page, form.locator('#dok'), path.resolve(document.file));
      await expect(form.locator('#fileId')).not.toHaveValue('', { timeout: 120000 });
      await expect(form.locator('#path')).not.toHaveValue('', { timeout: 120000 });
      await submitTenderForm(this.page, form, form.locator('#btn-cetak-dokumen'), this.state, beforeMutation);
    }
    snapshot = await readTenderServerPage(this.page, detailUrl, this.state);
    const links = documentLinks(snapshot);
    if (links.length !== 1 || !matchesFile(links[0])) throw new Error(`Dokumen ${label} belum unik pada server setelah reload.`);
    const url = assertTenderUrl(links[0].href, this.state);
    const download = await this.page.evaluate(async target => {
      const response = await fetch(target, {
        credentials: 'same-origin',
        redirect: 'follow'
      });
      if (new URL(response.url).protocol !== 'https:') throw new Error('Unduhan berita acara harus HTTPS.');
      const bytes = await response.arrayBuffer();
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      return {
        status: response.status,
        contentType: response.headers.get('content-type'),
        sha256: [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('')
      };
    }, url);
    const expectedHash = createHash('sha256').update(fs.readFileSync(document.file)).digest('hex');
    if (download.status !== 200 || !/pdf|octet-stream/i.test(download.contentType || '') || download.sha256 !== expectedHash) {
      throw new Error(`Isi dokumen ${label} yang diunduh berbeda dari PDF QA yang dikirim.`);
    }
    return {
      kind: document.kind,
      number: document.number,
      fileName: links[0].text.match(/^(.+?\.pdf)(?:\s|$)/i)[1],
      url,
      sha256: download.sha256,
      persistedAfterReload: true
    };
  }
}
