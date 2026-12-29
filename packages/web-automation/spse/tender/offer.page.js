import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect } from '@playwright/test';
import { isFinalTenderOfferStatus } from './completion.js';
import {
  clickTenderSigningAction,
  handleTenderSigningPopup,
  openTenderSigningProvider,
  readTenderSubmissionStatus,
  waitForTenderOfferCompletion,
} from './offer-signing.js';
import { resolveScheduleRange } from './schedule-clock.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { addMinutesToTenderDateTime } from './clarification.page.js';

export function tenderOfferTotal(text) {
  const match = /Total\s*\(Termasuk Pajak\)\s*:\s*Rp\.?\s*([\d.,]+)/i.exec(String(text || ''));
  if (!match) return null;
  return Number(match[1].replaceAll('.', '').replace(',', '.'));
}

function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export class TenderOfferPage {
  constructor(page, state, scenario, actor) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
    this.actor = actor;
  }

  async alignOfferScheduleClock(actorReturnUrl, scheduleKey = 'offerSubmission', fallbackIndex = 3) {
    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const { trainingSessionId } = schedule;
    const { window } = resolveScheduleRange(schedule, scheduleKey, fallbackIndex);
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error('Jadwal Upload Dokumen Penawaran Tender belum tersedia.');
    }
    const startTime = parseTenderDateTimeUtc(window.start);
    const endTime = parseTenderDateTimeUtc(window.end);
    const targetTime = addMinutesToTenderDateTime(window.start, 15);

    const training = new TrainingSessionPage(this.page);
    await training.joinNamedSession(trainingSessionId, actorReturnUrl);
    let activeTime = await training.readNamedSessionClock();
    let clockAdjusted = false;
    if (!Number.isFinite(activeTime) || activeTime < startTime + 5 * 60000 || activeTime > endTime - 5 * 60000) {
      const clockChange = await training.activateNamedAndSetTime(
        trainingSessionId,
        targetTime,
        actorReturnUrl,
      );
      if (clockChange?.clockUnavailable) {
        throw new Error('Jam kelas QA tidak dapat diverifikasi setelah penyesuaian tahap penawaran.');
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      throw new Error('Jam kelas QA belum berada di dalam jendela Upload Dokumen Penawaran.');
    }
    const activeDate = new Date(activeTime);
    const simulatedTime = [
      `${String(activeDate.getUTCDate()).padStart(2, '0')}-${String(activeDate.getUTCMonth() + 1).padStart(2, '0')}-${activeDate.getUTCFullYear()}`,
      `${String(activeDate.getUTCHours()).padStart(2, '0')}:${String(activeDate.getUTCMinutes()).padStart(2, '0')} WIB`,
    ].join(' ');
    return {
      simulatedTime,
      targetTime,
      clockAdjusted,
      window: {
        start: window.start,
        end: window.end,
      },
    };
  }

  async readOfferInfoText(scopeHeading = null) {
    const scopeSlice = text => {
      const normalized = String(text || '').replace(/\s+/g, ' ').trim();
      if (!scopeHeading) return normalized;
      const pattern = scopeHeading instanceof RegExp ? scopeHeading : new RegExp(scopeHeading, 'i');
      const startMatch = pattern.exec(normalized);
      if (!startMatch) return normalized;
      const tail = normalized.slice(startMatch.index);
      const nextHeader = tail.slice(startMatch[0].length).search(/Dokumen Penawaran\s+(?:Administrasi|Harga)\b|Undangan\b|Hasil Evaluasi\b/i);
      return nextHeader >= 0 ? tail.slice(0, startMatch[0].length + nextHeader).trim() : tail.trim();
    };
    const infoLocator = this.page.locator('#penawaran-info');
    if (await infoLocator.isVisible({ timeout: 5000 }).catch(() => false)) {
      return scopeSlice(await infoLocator.innerText());
    }
    const waitIfSupported = async (locator, timeout) => {
      if (typeof locator?.waitFor === 'function') {
        await locator.waitFor({
          state: 'visible',
          timeout
        }).catch(() => null);
      }
    };
    await waitIfSupported(this.page.getByText(/Penawaran Anda\b/i).first(), 20000);
    await waitIfSupported(this.page.getByText(/Status penawaran\s*:/i).first(), 15000);
    const bodyText = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    const start = bodyText.search(/Penawaran Anda\b/i);
    if (start < 0) {
      throw new Error('Bagian Penawaran Anda tidak ditemukan pada halaman detail Tender.');
    }
    return scopeSlice(bodyText.slice(start, start + 1200));
  }

  async verifyFinalSubmission(
    tenderUrl,
    {
      scopeHeading = null, docType = 'TECHNICAL_ADMINISTRATION_PRICE', reauthenticate = null
    } = {},
  ) {
    const loadAndRead = async () => {
      await this.page.goto(tenderUrl, { waitUntil: 'domcontentloaded' });
      if (typeof this.page.reload === 'function') {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
      }
      const statusAfter = await this.readOfferInfoText(scopeHeading);
      const signedOfferLink = this.page.getByRole('link', { name: /Lihat Penawaran|Unduh Penawaran/i })
        .or(this.page.getByRole('button', { name: /Lihat Penawaran|Unduh Penawaran/i }))
        .first();
      const signedOfferAvailable = typeof signedOfferLink?.waitFor === 'function'
        ? await signedOfferLink.waitFor({
          state: 'visible',
          timeout: 10000
        }).then(() => true).catch(() => false)
        : await signedOfferLink.isVisible().catch(() => false);
      const submission = await readTenderSubmissionStatus(this.page, this.state.tenderId, docType);
      return {
        statusAfter,
        signedOfferAvailable,
        submission,
        verifiedAfterReload: submission.status === 'SUBMITTED'
          && (Boolean(submission.submissionId) || signedOfferAvailable)
          && this.hasOfferBeenSubmitted(statusAfter),
      };
    };
    try {
      return await loadAndRead();
    } catch (error) {
      const isUnauthorized = error?.serviceEvidence?.httpStatus === 401
        || error?.serviceEvidence?.code === 'ERR_UNAUTHORIZED'
        || /Bagian Penawaran Anda tidak ditemukan|ERR_UNAUTHORIZED|HTTP 401/i.test(String(error?.message || ''));
      if (!isUnauthorized || typeof reauthenticate !== 'function') {
        throw error;
      }
      this.page = (await reauthenticate(this.page)) || this.page;
      return loadAndRead();
    }
  }

  hasOfferBeenSubmitted(statusText) {
    return isFinalTenderOfferStatus(statusText);
  }

  async populateExcelTemplate(templateBuffer, targetPrice) {
    const base64Input = templateBuffer.toString('base64');
    const modifiedBase64 = await this.page.evaluate(async ({ base64, price }) => {
      const perfMatch = performance
        .getEntriesByType('resource')
        .map(entry => entry.name)
        .find(url => /\/_uploader\/assets\/exceljs\.min-[A-Za-z0-9_-]+\.js/.test(url));
      const candidates = [
        perfMatch,
        '/spse/_uploader/assets/exceljs.min-DqmXengd.js',
        '/spse/_uploader/assets/exceljs.min-BC6ibxCZ.js',
      ].filter(Boolean);
      let mod = null;
      for (const candidate of candidates) {
        try {
          mod = await import(candidate);
          break;
        } catch {
          // try next candidate
        }
      }
      if (!mod) {
        throw new Error('Modul ExcelJS pada _uploader tidak ditemukan.');
      }
      const ExcelJS = mod.default?.Workbook ? mod.default : (mod.default?.default || mod);
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(bytes.buffer);
      const worksheet = workbook.worksheets[0];
      if (!worksheet) {
        throw new Error('Worksheet Template Pengadaan tidak ditemukan.');
      }
      const toNum = val => {
        if (typeof val === 'number') return val;
        const s = String(val ?? '').trim();
        if (!s) return 0;
        const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
        return Number(normalized) || 0;
      };
      let headerRowNum = 1;
      let colSatuan = 2;
      let colVolume = 3;
      let colHarga = 4;
      let colPajak = 5;
      let colKet = 6;
      let colPdn = 7;
      for (let r = 1; r <= Math.min(10, worksheet.rowCount || 10); r++) {
        const vals = worksheet.getRow(r).values || [];
        const lower = vals.map(v => String(v ?? '').trim().toLowerCase());
        const iSat = lower.findIndex(v => v === 'satuan');
        const iVol = lower.findIndex(v => v === 'volume' || v === 'vol');
        if (iSat > 0 && iVol > 0) {
          headerRowNum = r;
          colSatuan = iSat;
          colVolume = iVol;
          const iHarga = lower.findIndex(v => /harga/.test(v));
          const iPajak = lower.findIndex(v => /pajak/.test(v));
          const iKet = lower.findIndex(v => /keterangan/.test(v));
          const iPdn = lower.findIndex(v => /\bpdn\b/.test(v));
          if (iHarga > 0) colHarga = iHarga;
          if (iPajak > 0) colPajak = iPajak;
          if (iKet > 0) colKet = iKet;
          if (iPdn > 0) colPdn = iPdn;
          break;
        }
      }
      const headerRow = worksheet.getRow(headerRowNum).values;
      const debugRows = [];
      const dataRows = [];
      worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber <= headerRowNum) return;
        const satuan = String(row.getCell(colSatuan).value ?? '').trim();
        const volume = toNum(row.getCell(colVolume).value);
        debugRows.push([rowNumber, row.getCell(colSatuan).value, row.getCell(colVolume).value, row.getCell(colHarga).value]);
        if (satuan && volume > 0) {
          dataRows.push({
            row,
            volume,
          });
        }
      });
      if (dataRows.length === 0) {
        throw new Error(`Tidak ada baris item yang dapat diisi pada template Excel penawaran harga. HeaderRow=${headerRowNum} Header=${JSON.stringify(headerRow)} Rows=${JSON.stringify(debugRows.slice(0, 5))}`);
      }
      let remainingPrice = price;
      dataRows.forEach((entry, index) => {
        const isLast = index === dataRows.length - 1;
        const rowTotal = isLast
          ? remainingPrice
          : Math.floor(price / dataRows.length);
        remainingPrice -= rowTotal;
        const unitPrice = Math.round((rowTotal / entry.volume) * 100) / 100;
        entry.row.getCell(colHarga).value = unitPrice;
        entry.row.getCell(colPajak).value = 0;
        const existingDesc = String(entry.row.getCell(colKet).value ?? '').trim();
        entry.row.getCell(colKet).value = existingDesc || `Sesuai spesifikasi item ${index + 1}`;
        entry.row.getCell(colPdn).value = 'Ya';
        entry.row.commit();
      });
      const outBuffer = await workbook.xlsx.writeBuffer();
      const outBytes = new Uint8Array(outBuffer);
      let binaryOut = '';
      for (let i = 0; i < outBytes.length; i++) {
        binaryOut += String.fromCharCode(outBytes[i]);
      }
      return btoa(binaryOut);
    }, {
      base64: base64Input,
      price: targetPrice,
    });
    return Buffer.from(modifiedBase64, 'base64');
  }

  async signOffer(beforeMutation = async () => {}, signingPopups = new Set(), { docType = 'TECHNICAL_ADMINISTRATION_PRICE' } = {}) {
    const submitOfferBtn = this.page.getByRole('button', { name: /Ajukan Penawaran/i });
    const lanjutTandaTanganBtn = this.page.getByRole('button', { name: /Lanjut Tanda Tangan/i });
    const privyBtn = this.page.getByRole('button', { name: /Setuju & Lanjut Tanda Tangan/i });
    const sentHeading = this.page.getByText(/Dokumen Terkirim/i).first();

    const detectStep4 = (timeout = 20000) => Promise.race([
      submitOfferBtn.waitFor({
        state: 'visible',
        timeout
      }).then(() => 'submit').catch(() => null),
      privyBtn.waitFor({
        state: 'visible',
        timeout
      }).then(() => 'consent').catch(() => null),
      lanjutTandaTanganBtn.waitFor({
        state: 'visible',
        timeout
      }).then(() => 'lanjut').catch(() => null),
      sentHeading.waitFor({
        state: 'visible',
        timeout
      }).then(() => 'done').catch(() => null),
    ]);

    let step4State = await detectStep4(20000);
    let signingFlow = 'None';
    if (step4State === 'submit') {
      const confirmOfferBtn = this.page.getByRole('button', {
        name: 'Ya, Konfirmasi',
        exact: true
      });
      for (let submitAttempt = 1; submitAttempt <= 3; submitAttempt++) {
        await beforeMutation();
        if (!await confirmOfferBtn.isVisible().catch(() => false)) {
          await submitOfferBtn.click();
          await confirmOfferBtn.waitFor({
            state: 'visible',
            timeout: 15000
          });
        }
        try {
          await clickTenderSigningAction(this.page, confirmOfferBtn, 'procurementTenderOfferProcess');
          break;
        } catch (error) {
          if (submitAttempt >= 3 || error.serviceEvidence?.code !== 'InternalServerError') throw error;
          await this.page.waitForTimeout(4000);
          const nextState = await detectStep4(3000);
          if (nextState && nextState !== 'submit') break;
        }
      }
      step4State = await detectStep4(30000);
    }

    let providerOpened = false;
    let providerResult = null;
    for (let signAttempt = 1; signAttempt <= 10; signAttempt++) {
      if (await sentHeading.isVisible().catch(() => false)) {
        signingFlow = signingFlow === 'None' ? 'direct' : signingFlow;
        break;
      }

      if (!await privyBtn.isVisible().catch(() => false)
        && await lanjutTandaTanganBtn.isVisible().catch(() => false)) {
        signingFlow = 'Privy';
        await lanjutTandaTanganBtn.click().catch(() => null);
        await privyBtn.waitFor({
          state: 'visible',
          timeout: 10000
        }).catch(() => null);
      }

      if (await privyBtn.isVisible().catch(() => false)) {
        signingFlow = 'Privy';
        let initResult;
        try {
          initResult = await clickTenderSigningAction(this.page, privyBtn, 'procurementTenderOfferInitiateSign');
        } catch (error) {
          if (signAttempt < 8 && error.serviceEvidence?.code === 'InternalServerError') {
            await this.page.waitForTimeout(10000);
            continue;
          }
          throw error;
        }
        const providerPage = await openTenderSigningProvider(this.page, initResult, signingPopups);
        providerOpened = Boolean(providerPage);
        try {
          const popupOutcome = await handleTenderSigningPopup(providerPage, {
            otp: process.env.SPSE_TENDER_SIGNING_OTP?.trim(),
            isParentCompleted: async () => (
              await this.page.getByText(/Dokumen Terkirim/i).first().isVisible().catch(() => false)
            ),
          });
          providerResult = {
            ...popupOutcome,
            serverConfirmed: Boolean(popupOutcome?.completed)
          };
          break;
        } catch (error) {
          if (error.name === 'TenderSigningOtpRequiredError' || error.name === 'TenderSigningPendingError') {
            const submission = await readTenderSubmissionStatus(this.page, this.state.tenderId, docType).catch(() => null);
            if (submission?.status === 'SUBMITTED') {
              providerResult = {
                completed: true,
                serverConfirmed: true,
                providerUiError: error.name,
              };
              break;
            }
          }
          throw error;
        }
      }

      if (step4State === 'done') {
        signingFlow = signingFlow === 'None' ? 'direct' : signingFlow;
        break;
      }
      await this.page.waitForTimeout(5000);
    }

    if (signingFlow === 'None' && !await sentHeading.isVisible().catch(() => false)) {
      throw new Error('Penawaran belum selesai ditandatangani; tahap pembukaan tidak boleh dilanjutkan.');
    }

    const completionExcerpt = (await this.page.locator('body').innerText().catch(() => ''))
      .replace(/\s+/g, ' ').trim().slice(0, 400);
    return {
      signingFlow,
      providerOpened,
      providerResult: providerResult || {
        completed: true,
        serverConfirmed: signingFlow === 'direct'
      },
      completionExcerpt,
    };
  }

  async run(beforeMutation = async () => { }, options = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Identitas Tender belum tersedia untuk pengiriman penawaran penyedia.');
    }
    const mode = options.mode || 'full';
    const scheduleKey = options.scheduleKey || (mode === 'file1' ? 'offerFile1' : mode === 'file2' ? 'offerFile2' : 'offerSubmission');
    const fallbackIndex = options.fallbackIndex ?? 3;
    const docType = options.docType || (mode === 'file1'
      ? 'TECHNICAL_ADMINISTRATION'
      : mode === 'file2'
        ? 'PRICE'
        : 'TECHNICAL_ADMINISTRATION_PRICE');
    const queryType = options.queryType ?? (mode === 'file1'
      ? 'adm-teknis'
      : mode === 'file2'
        ? 'harga'
        : null);
    const scopeHeading = options.scopeHeading ?? (mode === 'file1'
      ? /Dokumen Penawaran Administrasi dan Teknis/i
      : mode === 'file2'
        ? /Dokumen Penawaran Harga/i
        : null);
    const reauthenticate = options.reauthenticate ?? null;

    const targetPrice = mode === 'file1' ? null : Number(this.scenario.offer?.prices?.[this.actor]);
    if (mode !== 'file1' && (!Number.isFinite(targetPrice) || targetPrice <= 0)) {
      throw new Error(`Harga penawaran QA untuk ${this.actor} belum dikonfigurasi.`);
    }

    const sourcePdfPath = this.scenario.providerQualification?.otherRequirementFile
      || this.scenario.packageData?.documents?.preparation;
    if (!sourcePdfPath || !fs.existsSync(sourcePdfPath)) {
      throw new Error(`Dokumen fixture PDF penawaran tidak ditemukan: ${sourcePdfPath || '-'}`);
    }

    const tenderUrl = new URL(`/spse/lelang/${this.state.tenderId}`, this.state.baseUrl);
    if (tenderUrl.origin !== new URL(this.state.baseUrl).origin) {
      throw new Error('Rute penawaran bukan berasal dari host Tender QA yang dipilih.');
    }

    const clockAlignment = await this.alignOfferScheduleClock(tenderUrl.href, scheduleKey, fallbackIndex);
    await this.page.goto(tenderUrl.href, { waitUntil: 'domcontentloaded' });
    const pkgLocator = this.page.getByText?.(this.state.packageName, { exact: false })?.first?.();
    if (typeof pkgLocator?.waitFor === 'function') {
      await pkgLocator.waitFor({
        state: 'visible',
        timeout: 20000
      }).catch(() => null);
    }
    const bodyText = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    if (!bodyText.includes(this.state.packageName)) {
      throw new Error('Nama paket pada detail Tender tidak cocok dengan manifest QA.');
    }

    const statusBefore = await this.readOfferInfoText(scopeHeading);
    const submissionBefore = await readTenderSubmissionStatus(this.page, this.state.tenderId, docType).catch(() => null);
    if (submissionBefore?.status === 'SUBMITTED' || this.hasOfferBeenSubmitted(statusBefore)) {
      const verified = await this.verifyFinalSubmission(tenderUrl.href, {
        scopeHeading,
        docType,
        reauthenticate,
      });
      if (verified.submission?.status !== 'SUBMITTED') {
        throw new Error('UI menyebut terkirim tetapi server belum mengonfirmasi SUBMITTED.');
      }
      return {
        actor: this.actor,
        tenderId: this.state.tenderId,
        docType,
        offerPrice: targetPrice,
        statusBefore,
        statusAfter: verified.statusAfter,
        signedOfferAvailable: verified.signedOfferAvailable,
        reconciledFromServer: true,
        submittedThisRun: false,
        verifiedAfterReload: true,
        submission: verified.submission,
        clockAlignment,
      };
    }

    const uploaderSuffix = queryType ? `/uploader?type=${queryType}` : '/uploader';
    const uploadLink = queryType
      ? this.page.locator(`button[onclick*="type=${queryType}"], a[href*="type=${queryType}"]`).first()
      : this.page.getByRole('button', { name: /Unggah Penawaran/i })
        .or(this.page.getByRole('link', { name: /Unggah Penawaran/i }))
        .first();
    await expect(uploadLink).toBeVisible({ timeout: 30000 });
    await this.page.waitForFunction(() => window.__cfRLUnblockHandlers !== false, null, { timeout: 10000 }).catch(() => {});

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `spse-tender-offer-${this.actor}-`));
    const signingPopups = new Set();
    const onSigningPopup = popup => signingPopups.add(popup);
    this.page.on('popup', onSigningPopup);
    try {
      const uploaderUrl = new URL(`/spse/lelang/${this.state.tenderId}${uploaderSuffix}`, this.state.baseUrl).href;
      await uploadLink.click();
      await this.page.waitForURL(new RegExp(`/spse/lelang/${this.state.tenderId}/uploader`), { timeout: 5000 })
        .catch(async () => {
          await this.page.goto(uploaderUrl, { waitUntil: 'domcontentloaded' });
        });

      // Step 0: Modal "Pernyataan Keamanan Dokumen"
      const securityContinueBtn = this.page.getByRole('button', {
        name: 'Lanjutkan',
        exact: true
      });
      await securityContinueBtn.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await securityContinueBtn.click();

      // Optional resubmit confirmation modal ("Unggah Penawaran Baru" -> "Ya, Unggah Ulang")
      const reuploadBtn = this.page.getByRole('button', { name: /Ya,\s*Unggah Ulang/i });
      if (await reuploadBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
        await beforeMutation();
        await reuploadBtn.click();
      }

      // Step 1: Administrasi & Teknis (skipped when mode === 'file2')
      const uploadedStep1Files = [];
      if (mode !== 'file2') {
        await this.page.getByText(/Masa Berlaku Penawaran|Dokumen Teknis|Dokumen Administrasi/i).first().waitFor({
          state: 'visible',
          timeout: 30000,
        });
        const step1FileInputs = this.page.locator('input[type="file"]');
        const step1InputCount = await step1FileInputs.count();
        if (step1InputCount === 0) {
          throw new Error('Tidak menemukan input file pada langkah Administrasi & Teknis.');
        }
        await beforeMutation();
        for (let i = 0; i < step1InputCount; i++) {
          const fileName = `dok-penawaran-${this.actor}-${i + 1}.pdf`;
          const filePath = path.join(tempDir, fileName);
          fs.copyFileSync(sourcePdfPath, filePath);
          await step1FileInputs.nth(i).setInputFiles(filePath);
          await expect(this.page.getByText(fileName, { exact: false }).first()).toBeVisible({ timeout: 15000 });
          uploadedStep1Files.push(fileName);
        }

        const nextButtonStep1 = this.page.getByRole('button', {
          name: 'Berikutnya',
          exact: true
        });
        await expect(nextButtonStep1).toBeEnabled({ timeout: 15000 });
        await nextButtonStep1.click();

        const confirmStep1Btn = this.page.getByRole('button', {
          name: 'Ya, Lanjutkan',
          exact: true
        });
        await confirmStep1Btn.waitFor({
          state: 'visible',
          timeout: 15000
        });
        await confirmStep1Btn.click();
      }

      // Step 2: Penawaran Harga (skipped when mode === 'file1')
      const uploadedStep2Files = [];
      if (mode !== 'file1') {
        if (mode === 'file2') await beforeMutation();
        const downloadTemplateBtn = this.page.getByRole('button', { name: /Unduh Template/i });
        await downloadTemplateBtn.waitFor({
          state: 'visible',
          timeout: 30000
        });

        const [download] = await Promise.all([
          this.page.waitForEvent('download', { timeout: 30000 }),
          downloadTemplateBtn.click(),
        ]);
        const downloadedPath = await download.path();
        if (!downloadedPath) {
          throw new Error('Gagal mengunduh file template Excel penawaran harga.');
        }
        const templateBuffer = fs.readFileSync(downloadedPath);
        const populatedBuffer = await this.populateExcelTemplate(templateBuffer, targetPrice);
        const excelPath = path.join(tempDir, `penawaran-harga-${this.state.tenderId}.xlsx`);
        fs.writeFileSync(excelPath, populatedBuffer);

        const excelInput = this.page.locator('input[type="file"][accept=".xlsx"]').first();
        await excelInput.setInputFiles(excelPath);

        // Wait until Rincian Penawaran Harga parses the Excel file and shows Rp total
        await this.page.waitForFunction(
          () => {
            const text = document.body?.innerText || '';
            return /Total\s*\(Termasuk Pajak\)\s*:\s*Rp\.?\s*[1-9]/i.test(text);
          },
          null,
          { timeout: 30000 },
        );

        const pdnInput = this.page.locator('input[name="singleRowPdnPercentage"]');
        if (await pdnInput.isVisible({ timeout: 2000 }).catch(() => false)) {
          const currentPdn = await pdnInput.inputValue();
          if (!currentPdn) {
            await pdnInput.fill('100');
          }
        }

        // Upload any additional price checklist files (Dokumen Tambahan)
        const additionalInputs = this.page.locator('input[type="file"]:not([accept=".xlsx"])');
        const additionalCount = await additionalInputs.count();
        for (let i = 0; i < additionalCount; i++) {
          const fileName = `dok-harga-${this.actor}-${i + 1}.pdf`;
          const filePath = path.join(tempDir, fileName);
          fs.copyFileSync(sourcePdfPath, filePath);
          await additionalInputs.nth(i).setInputFiles(filePath);
          await expect(this.page.getByText(fileName, { exact: false }).first()).toBeVisible({ timeout: 15000 });
          uploadedStep2Files.push(fileName);
        }

        const nextButtonStep2 = this.page.getByRole('button', {
          name: 'Berikutnya',
          exact: true
        });
        await expect(nextButtonStep2).toBeEnabled({ timeout: 15000 });
        await nextButtonStep2.click();

        const confirmStep2Btn = this.page.getByRole('button', {
          name: 'Ya, Lanjutkan',
          exact: true
        });
        await confirmStep2Btn.waitFor({
          state: 'visible',
          timeout: 15000
        });
        await confirmStep2Btn.click();
      }

      // Step 3: Enkripsi & Upload
      await this.page.getByText('Unggah Berhasil', { exact: false }).first().waitFor({
        state: 'visible',
        timeout: 90000,
      });
      const nextButtonStep3 = this.page.getByRole('button', {
        name: 'Berikutnya',
        exact: true
      });
      await expect(nextButtonStep3).toBeEnabled({ timeout: 15000 });
      await nextButtonStep3.click();

      // Modal "Lanjut ke Surat Penawaran?" with virus-free checkbox
      const virusDeclarationText = this.page.getByText(/bebas dari virus, malware/i);
      await virusDeclarationText.waitFor({
        state: 'visible',
        timeout: 15000
      });
      const modalCheckbox = this.page.locator('input[type="checkbox"]').last();
      if (!await modalCheckbox.isChecked().catch(() => false)) {
        await modalCheckbox.check({ force: true });
      }
      const confirmStep3Btn = this.page.getByRole('button', {
        name: 'Ya, Lanjutkan',
        exact: true
      });
      await confirmStep3Btn.click();

      // Step 4: Surat Penawaran & TTE Privy
      const signing = await this.signOffer(beforeMutation, signingPopups, { docType });

      const backBtn = this.page.locator('#btn-back-success')
        .or(this.page.getByRole('button', { name: /Kembali ke SPSE/i }))
        .first();
      if (await backBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await backBtn.click().catch(() => null);
      }

      const verified = await waitForTenderOfferCompletion(
        () => this.verifyFinalSubmission(tenderUrl.href, {
          scopeHeading,
          docType,
          reauthenticate,
        }),
      );

      return {
        actor: this.actor,
        tenderId: this.state.tenderId,
        docType,
        offerPrice: targetPrice,
        uploadedStep1Files,
        uploadedStep2Files,
        signingFlow: signing.signingFlow,
        completionExcerpt: signing.completionExcerpt,
        statusBefore,
        statusAfter: verified.statusAfter,
        signedOfferAvailable: verified.signedOfferAvailable,
        submission: verified.submission,
        reconciledFromServer: false,
        submittedThisRun: true,
        verifiedAfterReload: verified.verifiedAfterReload,
        clockAlignment,
      };
    } finally {
      this.page.off('popup', onSigningPopup);
      fs.rmSync(tempDir, {
        recursive: true,
        force: true
      });
    }
  }
}

