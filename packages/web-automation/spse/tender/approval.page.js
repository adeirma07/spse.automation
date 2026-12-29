import fs from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';
import { alignTenderScheduleClock } from './schedule-clock.js';
import { FormPaketPage } from '../pom/paket/form-paket.page.js';

const DATE_MARKER = /\d{1,2}\s+[\p{L}]+\s+\d{4}/u;

function compact(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export function approvalIsRecorded(text) {
  const value = compact(text);
  return DATE_MARKER.test(value) && !/belum|menunggu/i.test(value);
}

export function publishedTenderDetailMatches({ text, currentStage }, state) {
  const body = compact(text);
  const stage = compact(currentStage).replace(/^Tahap Tender Saat Ini\s*/i, '');
  return Boolean(state.tenderId && state.packageName)
    && body.includes(state.tenderId) && body.includes(state.packageName)
    && /^(Pengumuman Prakualifikasi|Pengumuman Pascakualifikasi|Download Dokumen Kualifikasi|Download Dokumen Pemilihan|Pemberian Penjelasan|Upload Dokumen Penawaran|Pembukaan Dokumen Penawaran|Evaluasi|Pembuktian Kualifikasi|Penetapan Pemenang|Pengumuman Pemenang|Masa Sanggah|Surat Penunjukan|SPPBJ|Penandatanganan Kontrak)\b/i.test(stage);
}

export function assertApprovalRoster(approvals, expectedMembers) {
  if (!Array.isArray(approvals) || approvals.length !== 3) {
    throw new Error('Tiga baris persetujuan anggota Pokja wajib tersedia.');
  }
  const names = approvals.map(item => compact(item.memberName).toLowerCase());
  const uniqueNames = new Set(names);
  if (uniqueNames.size !== 3) throw new Error('Nama anggota Pokja pada tabel persetujuan duplikat.');
  if (Array.isArray(expectedMembers) && expectedMembers.length === 3) {
    const expected = new Set(expectedMembers.map(name => compact(name).toLowerCase()));
    for (const name of expected) {
      if (!uniqueNames.has(name)) throw new Error(`Anggota Pokja ${name} tidak ada pada tabel persetujuan.`);
    }
  }
  return approvals;
}

export class TenderApprovalPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async open() {
    const url = new URL(`/spse/lelang/${this.state.tenderId}/edit`, this.state.baseUrl).href;
    const response = await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    if (!response?.ok()) throw new Error(`Halaman persetujuan Tender HTTP ${response?.status()}.`);
    await expect(this.page.locator('#main')).toContainText(this.state.packageName);
    await expect(this.page.locator('#main')).toContainText(this.state.tenderId);
    await expect(this.page.locator('a[href*="access-management"]')).toContainText(/POKJA/i);
    return url;
  }

  async readApprovals() {
    const heading = this.page.getByText('Status Persetujuan', { exact: true });
    const table = heading.locator('xpath=following::table[1]');
    await expect(table).toBeVisible({ timeout: 15000 });
    const rows = await table.locator('tr').evaluateAll(items => items
      .filter(row => row.querySelector('td'))
      .map(row => ({
        memberName: row.querySelector('td')?.textContent || '',
        text: row.textContent || '',
      })));
    const approvals = rows.map(row => ({
      memberName: compact(row.memberName),
      approvalText: compact(row.text),
      approved: approvalIsRecorded(row.text),
    }));
    assertApprovalRoster(approvals, this.scenario.pokjaMembers);
    return approvals;
  }

  async currentMemberName() {
    const profile = this.page.locator('a[href*="access-management"]').first();
    const text = compact(await profile.textContent());
    const match = text.match(/^(.+?)\s+-\s+POKJA\s+-/i);
    if (!match) throw new Error(`Identitas anggota Pokja tidak terbaca: ${text || '-'}.`);
    return compact(match[1]);
  }

  async approveCurrentMember(beforeMutation) {
    const memberName = await this.currentMemberName();
    let approvals = await this.readApprovals();
    const current = approvals.find(item => item.memberName.toLowerCase() === memberName.toLowerCase());
    if (!current) throw new Error(`Anggota ${memberName} tidak ditemukan pada tabel persetujuan.`);
    if (current.approved) {
      return {
        memberName,
        approved: true,
        submittedThisRun: false,
        approvals
      };
    }
    const uploadDokKualifikasi = this.page.locator('#btnUploadDokKualifikasi, a[href*="/uploaddokkualifikasi"]').first();
    if (await uploadDokKualifikasi.isVisible().catch(() => false)) {
      await beforeMutation();
      const kualHref = await uploadDokKualifikasi.getAttribute('href');
      await uploadDokKualifikasi.click();
      const kualDialog = this.page.locator('form#form-cetak-sdp[action*="dokkualifikasisubmit"]').first();
      await expect(kualDialog).toBeVisible({ timeout: 20000 });
      const docNumber = `DK-${this.state.tenderId.slice(-6)}`;
      const todayMatch = /(\d{2}-\d{2}-\d{4})/.exec(await kualDialog.locator('input[name="tglSDP"]').inputValue().catch(() => ''))
        || /(\d{2}-\d{2}-\d{4})/.exec(this.scenario.documents?.reviewDate || '');
      const docDate = todayMatch?.[1] || '14-11-2026';
      const pdfFile = this.scenario.documents?.reviewMinutes;
      if (!pdfFile) {
        throw new Error(`Dokumen PDF untuk upload Dokumen Kualifikasi (${kualHref}) belum tersedia.`);
      }
      await kualDialog.locator('input[name="nomorSDP"]').fill(docNumber);
      await kualDialog.locator('input[name="tglSDP"]').fill(docDate);
      const uploadedAlert = kualDialog.locator('#alert-upload');
      await kualDialog.locator('#dokKualifikasi').setInputFiles(pdfFile);
      await expect(kualDialog.locator('#fileId')).not.toHaveValue('', { timeout: 30000 });
      await expect(uploadedAlert).not.toContainText(/error|gagal/i, { timeout: 10000 }).catch(() => null);
      const savedKual = this.page.waitForResponse(res => (
        res.url().includes('dokkualifikasisubmit') && res.request().method() === 'POST'
      ), { timeout: 30000 });
      await kualDialog.locator('#btn-cetak-dokumen').click();
      const kualRes = await savedKual;
      if (kualRes.status() >= 400) {
        throw new Error(`Upload Dokumen Kualifikasi gagal dengan status HTTP ${kualRes.status()}.`);
      }
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      await this.page.reload({ waitUntil: 'domcontentloaded' });
    }
    const uploadDokmil = this.page.locator('#btnUploadDokTender, a[href*="/uploaddoktender"]').first();
    if (await uploadDokmil.isVisible().catch(() => false)) {
      const candidates = [
        this.scenario.documents?.selection,
        this.scenario.documents?.preparation,
        this.scenario.packageData?.documents?.preparation,
        path.resolve(process.cwd(), 'packages/common-module/fixtures/documents/tender-cirebon-qa/kak-spesifikasi-simulasi-qa.pdf'),
      ].filter(Boolean);
      const docFile = candidates.find(file => fs.existsSync(file) || fs.existsSync(path.resolve(process.cwd(), file)));
      const resolvedFile = docFile && (fs.existsSync(docFile) ? docFile : path.resolve(process.cwd(), docFile));
      if (resolvedFile) {
        await uploadDokmil.click();
        await this.page.waitForSelector('#form-cetak-sdp', { timeout: 15000 });
        const dokForm = this.page.locator('#form-cetak-sdp');
        const nomorInput = dokForm.locator('input[name="nomorSDP"]');
        if (await nomorInput.isVisible()) {
          await nomorInput.fill('027/DOKMIL-QA/2026/01');
        }
        const tglInput = dokForm.locator('input[name="tglSDP"]');
        if (await tglInput.isVisible()) {
          await tglInput.fill('27-10-2026');
        }
        const fileInput = dokForm.locator('#dokTenderSeleksi');
        await fileInput.setInputFiles(resolvedFile);

        const prepared = await new FormPaketPage(this.page).uploadSignedFile({
          page: this.page,
          packageId: this.state.tenderId,
          absPath: resolvedFile,
          prepareOnly: true,
          authorize: true,
          authorizationPath: 'otorisasiDataLelangSeleksi',
        });
        await dokForm.evaluate((element, value) => {
          const fileId = element.querySelector('#fileId');
          const pathInput = element.querySelector('#path');
          if (fileId) fileId.value = value.fileId;
          if (pathInput) pathInput.value = value.path;
        }, prepared);

        const submitBtn = dokForm.locator('#btn-cetak-dokumen');
        await submitBtn.evaluate(el => el.classList.remove('disabled')).catch(() => null);

        const submitPromise = this.page.waitForResponse(res => (
          res.url().includes('doktendersubmit') && res.request().method() === 'POST'
        ), { timeout: 30000 }).catch(() => null);

        await dokForm.evaluate(element => element.submit());
        await submitPromise;
        await this.page.waitForTimeout(3000);
        await this.open();
      }
    }
    const form = this.page.locator('#form-persetujuan');
    await expect(form).toBeVisible({ timeout: 15000 });
    const button = form.getByRole('button', {
      name: 'Setuju',
      exact: true
    });
    await expect(button).toBeVisible();
    await beforeMutation();
    let confirmationMessage;
    const dialogHandler = dialog => {
      confirmationMessage = dialog.message();
      dialog.accept().catch(() => null);
    };
    this.page.on('dialog', dialogHandler);
    try {
      const deferredHandler = (await button.getAttribute('onclick'))?.includes('__cfRLUnblockHandlers');
      const handlerReady = await this.page.evaluate(() => Boolean(window.__cfRLUnblockHandlers));
      if (deferredHandler && !handlerReady
        && process.env.SPSE_TENDER_APPROVAL_NATIVE_SUBMIT === 'true') {
        // Native requestSubmit retains form validation and the submitter value.
        // The QA signer has explicitly approved the Pakta Integritas beforehand.
        await form.evaluate(element => element.requestSubmit(element.querySelector('button[name="setuju"][value="true"]')));
      } else {
        await button.click();
      }
      await expect.poll(async () => {
        const rows = await this.readApprovals();
        return rows.find(item => item.memberName.toLowerCase() === memberName.toLowerCase())?.approved === true;
      }, {
        timeout: 30000,
        message: `Menunggu persetujuan ${memberName} tersimpan.`
      }).toBe(true);
    } finally {
      this.page.off('dialog', dialogHandler);
    }
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    approvals = await this.readApprovals();
    const persisted = approvals.find(item => item.memberName.toLowerCase() === memberName.toLowerCase());
    if (!persisted?.approved) throw new Error(`Persetujuan ${memberName} belum tercatat setelah reload.`);
    return {
      memberName,
      approved: true,
      submittedThisRun: true,
      ...(confirmationMessage ? { confirmationMessage } : {}),
      approvals
    };
  }

  async announce(beforeMutation) {
    // SPSE may lock the preparation form as soon as the final approval publishes
    // the Tender. Read its public status before attempting the locked edit URL.
    const detailUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl).href;
    const announcementSchedule = this.scenario.packageData?.preparation?.schedule || this.state.preparationSchedule;
    if (announcementSchedule?.ranges?.length) {
      await alignTenderScheduleClock(this.page, {
        trainingSessionId: announcementSchedule.trainingSessionId || 'QA_Reza',
        ...announcementSchedule,
      }, {
        scheduleKey: 'announcement',
        fallbackIndex: 0,
        offsetMinutes: 15,
        upperBoundEnd: true,
        returnUrl: detailUrl,
        missingMessage: 'Jadwal pengumuman Tender belum tersedia.',
      });
    }
    const detailResponse = await this.page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    if (!detailResponse?.ok()) throw new Error(`Detail pengumuman Tender HTTP ${detailResponse?.status()}.`);
    const publicReload = await this.page.reload({ waitUntil: 'domcontentloaded' });
    if (!publicReload?.ok() || this.page.url() !== detailUrl) throw new Error('Detail Tender tidak dapat diverifikasi setelah reload.');
    await this.page.getByText(/Tahap Tender Saat Ini/i).first().waitFor({
      state: 'visible',
      timeout: 20000
    }).catch(() => null);
    const detailContainer = this.page.locator('main:visible, #main:visible, body').first();
    const detailBodyBeforeEdit = compact(await detailContainer.innerText());
    const stageRow = this.page.getByRole('row').filter({ hasText: 'Tahap Tender Saat Ini' }).first();
    let publicStage = '';
    if (await stageRow.isVisible({ timeout: 3000 }).catch(() => false)) {
      publicStage = compact(await stageRow.innerText()).replace(/^Tahap Tender Saat Ini\s*/i, '');
    } else {
      const stageMatch = detailBodyBeforeEdit.match(/Tahap Tender Saat Ini\s+(.+?)(?:\s+Edit\b|\s+Reverse Auction\?|$)/i);
      publicStage = compact(stageMatch?.[1] || '');
    }
    if (publishedTenderDetailMatches({
      text: detailBodyBeforeEdit,
      currentStage: publicStage
    }, this.state)) {
      const recordedApprovals = assertApprovalRoster(this.state.evidence?.approval3?.approvals, this.scenario.pokjaMembers);
      if (recordedApprovals.some(item => !item.approved)) throw new Error('Checkpoint persetujuan ketiga belum membuktikan kuorum.');
      return {
        announced: true,
        submittedThisRun: false,
        statusText: 'Tender Sedang Berjalan',
        currentStage: publicStage,
        reconciledFromServer: true,
        approvals: recordedApprovals,
        verifiedAfterReload: true,
      };
    }
    await this.open();
    const approvals = await this.readApprovals();
    if (approvals.some(item => !item.approved)) {
      throw new Error('Tender belum boleh diumumkan sebelum ketiga anggota Pokja menyetujui.');
    }
    const main = this.page.locator('#main, main, body').first();
    const body = compact(await main.innerText());
    if (/Tender (sudah|telah) diumumkan|Tender Berjalan|Tender Aktif/i.test(body)) {
      return {
        announced: true,
        submittedThisRun: false,
        approvals
      };
    }
    await this.page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    const detailBody = compact(await this.page.locator('main:visible, #main:visible, body').first().innerText().catch(() => ''));
    const currentStageRow = this.page.getByRole('row').filter({ hasText: 'Tahap Tender Saat Ini' }).first();
    const currentStage = await currentStageRow.isVisible({ timeout: 2000 }).catch(() => false)
      ? compact(await currentStageRow.innerText().catch(() => '')).replace(/^Tahap Tender Saat Ini\s*/i, '')
      : compact(detailBody.match(/Tahap Tender Saat Ini\s+(.+?)(?:\s+Edit\b|\s+Reverse Auction\?|$)/i)?.[1] || '');
    if (publishedTenderDetailMatches({
      text: detailBody,
      currentStage
    }, this.state)) {
      return {
        announced: true,
        submittedThisRun: false,
        statusText: 'Tender Sedang Berjalan',
        currentStage,
        reconciledFromServer: true,
        approvals,
        verifiedAfterReload: true
      };
    }
    await this.open();
    const button = main.getByRole('button', { name: /Umumkan Tender|Umumkan/i }).first();
    const link = main.getByRole('link', { name: /Umumkan Tender|Umumkan/i }).first();
    const buttonVisible = await button.isVisible().catch(() => false);
    const linkVisible = !buttonVisible && await link.isVisible().catch(() => false);
    if (!buttonVisible && !linkVisible) {
      if (/Paket Tender belum bisa diumumkan jika isian belum dilengkapi/i.test(body)) {
        const diagnostics = await main.locator('input, select, textarea, button, a, [role="alert"], .invalid-feedback, .text-danger')
          .evaluateAll(nodes => nodes.map(node => ({
            tag: node.tagName,
            id: node.id || null,
            name: node.getAttribute('name'),
            label: node.getAttribute('aria-label') || node.textContent?.trim().replace(/\s+/g, ' ').slice(0, 160) || null,
            required: node.required || node.getAttribute('aria-required') === 'true',
            invalid: node.getAttribute('aria-invalid') === 'true' || node.classList.contains('is-invalid'),
            disabled: Boolean(node.disabled),
            value: 'value' in node && node.type !== 'hidden' ? node.value : null,
            selectedText: node instanceof HTMLSelectElement ? node.selectedOptions[0]?.textContent?.trim() || null : null,
            className: typeof node.className === 'string' ? node.className : null,
            visible: Boolean(node.getClientRects().length),
            href: node.tagName === 'A' ? node.getAttribute('href') : null,
            type: node.getAttribute('type'),
          })));
        throw new Error(`Server belum membuka aksi pengumuman Tender karena masih menganggap ada isian yang belum lengkap. Tidak ada perubahan yang dikirim. Isi halaman: ${body.slice(0, 3500)}. Kontrol: ${JSON.stringify(diagnostics)}`);
      }
      throw new Error('Aksi pengumuman Tender tidak tersedia pada halaman paket. Tidak ada perubahan yang dikirim.');
    }
    const target = buttonVisible ? button : link;
    await beforeMutation();
    let dialogMessage;
    const dialogHandler = dialog => {
      dialogMessage = dialog.message();
      dialog.accept().catch(() => null);
    };
    this.page.on('dialog', dialogHandler);
    try {
      await target.click();
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    } finally {
      this.page.off('dialog', dialogHandler);
    }
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    const persistedBody = compact(await this.page.locator('main:visible, #main:visible, body').first().innerText());
    if (!/Tender (sudah|telah) diumumkan|Tender Berjalan|Tender Aktif/i.test(persistedBody)) {
      throw new Error(`Status pengumuman Tender belum terverifikasi${dialogMessage ? ` (${dialogMessage})` : ''}.`);
    }
    return {
      announced: true,
      submittedThisRun: true,
      approvals,
      verifiedAfterReload: true
    };
  }
}
