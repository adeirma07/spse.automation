import { expect } from '@playwright/test';
import { ContractSigningPage } from '../pom/paket/contract-signing.page.js';
import { isFinalContractStatus } from '../utils/contract-signing.js';
import {
  expectedTenderContractPrice, sppbjRecord, tenderMoney, TENDER_FINALIZATION_VERSION
} from './finalization-evidence.js';
import {
  readTenderServerPage, tenderListUrl, observationSummary, assertTenderUrl, submitTenderForm, fillTenderFormField
} from './finalization-server.page.js';
import { assertTenderStageCompletion } from './completion.js';
import { resolveScheduleRange } from './schedule-clock.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { addMinutesToTenderDateTime } from './clarification.page.js';
import { TenderEkontrakPage } from './ekontrak.page.js';

function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export class TenderContractPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async alignContractScheduleClock(actorReturnUrl) {
    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const { trainingSessionId } = schedule;
    // Range index 11 is "Penandatanganan Kontrak" in 12-row schedule
    const { window } = resolveScheduleRange(schedule, 'contract', 11);
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error('Jadwal Penandatanganan Kontrak Tender belum tersedia.');
    }
    const startTime = parseTenderDateTimeUtc(window.start);
    const endTime = parseTenderDateTimeUtc(window.end);
    const targetTime = addMinutesToTenderDateTime(window.start, 15);

    const training = new TrainingSessionPage(this.page);
    await training.joinNamedSession(trainingSessionId, actorReturnUrl);
    let activeTime = await training.readNamedSessionClock();
    let clockAdjusted = false;
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      const clockChange = await training.activateNamedAndSetTime(
        trainingSessionId,
        targetTime,
        actorReturnUrl,
      );
      if (clockChange?.clockUnavailable) {
        throw new Error('Jam kelas QA tidak dapat diverifikasi setelah penyesuaian penandatanganan kontrak.');
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      throw new Error('Jam kelas QA belum berada di dalam jendela Penandatanganan Kontrak.');
    }
    const activeDate = new Date(activeTime);
    const simulatedTime = [
      `${String(activeDate.getUTCDate()).padStart(2, '0')}-${String(activeDate.getUTCMonth() + 1).padStart(2, '0')}-${activeDate.getUTCFullYear()}`,
      `${String(activeDate.getUTCHours()).padStart(2, '0')}:${String(activeDate.getUTCMinutes()).padStart(2, '0')} WIB`,
    ].join(' ');
    return {
      trainingSessionId,
      window,
      targetTime,
      activeTime,
      simulatedTime,
      clockAdjusted,
    };
  }

  async inspect() {
    const sppbj = this.state.evidence?.sppbj;
    assertTenderStageCompletion('sppbj', sppbj, this.state);
    const snapshot = await readTenderServerPage(this.page, tenderListUrl(this.state), this.state, 'Nomor SPPBJ');
    const record = sppbjRecord(snapshot, {
      number: sppbj.sppbjNumber,
      id: sppbj.sppbjId,
      provider: sppbj.winnerName
    });
    if (!record) throw new Error('Record SPPBJ yang sudah diverifikasi tidak ditemukan.');
    if (!record.contractUrl) throw new Error('Tautan Surat Perjanjian pada record SPPBJ belum tersedia.');
    const detail = await readTenderServerPage(this.page, assertTenderUrl(record.contractUrl, this.state), this.state);
    const form = this.page.locator('#formPerjanjian');
    await expect(form).toBeVisible();
    const contractNumber = (await form.locator('input[name="kontrak.kontrak_no"]').inputValue()).trim();
    const detailValue = tenderMoney(await form.locator('#nilaiKontrak_f').inputValue());
    if (detailValue !== record.value) throw new Error('Detail nomor/nilai kontrak berbeda dari record daftar server.');
    return {
      snapshot,
      detail,
      record: {
        ...record,
        contractLabel: record.contractNumber,
        contractNumber: contractNumber || null
      }
    };
  }

  async verify() {
    const {
      snapshot, detail, record
    } = await this.inspect();
    const expected = this.scenario.contract;
    const expectedValue = Number(expected?.value ?? expectedTenderContractPrice(this.state));
    if (!record.contractUrl || record.contractNumber !== expected?.number || record.value !== expectedValue
      || !isFinalContractStatus(record.status)) {
      const error = new Error('Surat Perjanjian belum tersimpan dengan nomor/nilai yang benar dan status tanda tangan final.');
      error.name = 'PendingTenderContractSignatureError';
      throw error;
    }
    const manual = record.status.trim().toLowerCase() === 'selesai';
    let progress = this.state.evidence.contractProgress;
    if (manual && (!progress?.contractId || ['sskk', 'spmk', 'payment', 'physical', 'fho'].some(key => !progress[key]?.persisted))) throw new Error('Bukti seluruh bagian e-Kontrak Tender belum tersedia untuk status Selesai.');
    if (manual && this.scenario.ekontrak && !progress?.pnbp?.persisted) {
      const completion = new TenderEkontrakPage(this.page, this.state, this.scenario);
      progress = {
        ...progress,
        pnbp: await completion.ensurePnbpPaid(),
      };
      this.state.evidence.contractProgress = progress;
    }
    return {
      baseUrl: this.state.baseUrl,
      packageId: this.state.packageId,
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      winnerName: record.provider,
      sppbjId: record.id,
      sppbjNumber: record.number,
      contractNumber: record.contractNumber,
      contractValue: record.value,
      contractDrafted: true,
      persisted: true,
      signed: !manual,
      serverCompleted: manual,
      completionMode: manual ? 'SPSE_ECONTRACT' : 'DIGITAL_SIGNATURE',
      ...(manual ? {
        contractId: progress.contractId,
        ekontrak: progress
      } : {}),
      finalStatus: {
        url: snapshot.url,
        statusCandidates: [record.status]
      },
      verifiedAfterReload: true,
      verificationVersion: TENDER_FINALIZATION_VERSION,
      serverVerification: {
        record: observationSummary(snapshot, record),
        detail: observationSummary(detail, {
          id: record.id,
          contractNumber: record.contractNumber,
          value: record.value
        }),
        ...(manual ? Object.fromEntries(['sskk', 'spmk', 'payment', 'physical', 'fho'].map(key => [key, progress[key]])) : {})
      },
    };
  }

  async run(onBeforeMutation = async () => { }, onProgress = async () => { }) {
    const config = this.scenario.contract;
    const expectedValue = Number(config?.value ?? expectedTenderContractPrice(this.state));
    if (!config?.number || !Number.isFinite(expectedValue) || expectedValue <= 0) {
      throw new Error('Nomor dan nilai kontrak wajib dikonfigurasi.');
    }
    if (new URL(this.state.baseUrl).origin === 'https://pengadaan.eproc.dev' && this.scenario.ekontrak) {
      const serverRequiredFields = [
        'kontrak.kontrak_lingkup_pekerjaan',
        'kontrak.kontrak_wakil_penyedia',
        'kontrak.kontrak_jabatan_wakil',
        'kontrak.no_sk_ppk_kontrak',
        'kontrak.kontrak_namarekening',
        'kontrak.kontrak_norekening',
        'kontrak.kontrak_namapemilikrekening',
      ];
      const missing = serverRequiredFields.filter(name => !String(config.fields?.[name] || '').trim());
      if (missing.length) {
        throw new Error(`Konfigurasi Surat Perjanjian SPSE v6 belum mengisi field wajib server: ${missing.join(', ')}.`);
      }
    }
    const { record } = await this.inspect();
    if (isFinalContractStatus(record.status)) {
      if (this.scenario.ekontrak && !this.state.evidence.contractProgress?.pnbp?.persisted) {
        const completion = new TenderEkontrakPage(this.page, this.state, this.scenario);
        const progress = await completion.complete(onBeforeMutation, onProgress);
        this.state.evidence.contractProgress = progress;
      }
      return this.verify();
    }
    if (!record.contractUrl) throw new Error('Tautan Surat Perjanjian pada record SPPBJ belum tersedia.');
    const schedule = await this.alignContractScheduleClock(tenderListUrl(this.state));
    const url = assertTenderUrl(record.contractUrl, this.state);
    await readTenderServerPage(this.page, url, this.state);
    const form = this.page.locator('#formPerjanjian');
    await expect(form).toBeVisible();
    const number = form.locator('input[name="kontrak.kontrak_no"]');
    const current = (await number.inputValue()).trim();
    if (current && current !== config.number) throw new Error('Nomor kontrak tersimpan berbeda; tidak ditimpa.');
    if (!current) {
      if (!config.fields || !Object.keys(config.fields).length) throw new Error('Data formulir kontrak Tender belum dikonfigurasi.');
      await number.fill(config.number);
      for (const [name, value] of Object.entries(config.fields)) {
        if (!/^kontrak\.[a-z_]+$/.test(name) || name === 'kontrak.kontrak_no' || value == null) throw new Error(`Field kontrak tidak valid: ${name}`);
        const input = form.locator(`[name="${name}"]`);
        await expect(input).toHaveCount(1);
        await fillTenderFormField(input, value);
      }
      const invalidRequired = await form.locator(':invalid').evaluateAll(elements => elements
        .map(element => element.getAttribute('name') || element.id || element.tagName.toLowerCase()));
      if (invalidRequired.length) {
        throw new Error(`Form Surat Perjanjian masih memiliki field wajib/validasi browser yang belum benar: ${[...new Set(invalidRequired)].join(', ')}.`);
      }
      await submitTenderForm(this.page, form, form.locator('#save'), this.state, onBeforeMutation);
      await readTenderServerPage(this.page, url, this.state);
      await expect(number).toHaveValue(config.number);
      const savedScope = await form.locator('textarea[name="kontrak.kontrak_lingkup_pekerjaan"]').inputValue();
      const scopeText = savedScope.replace(/<br\s*\/?\s*>/gi, '\n')
        .replace(/<\/p\s*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .trim();
      if (scopeText !== String(config.fields['kontrak.kontrak_lingkup_pekerjaan'] || '').trim()) {
        throw new Error('Lingkup pekerjaan SSKK belum tersimpan sesuai konfigurasi setelah reload server.');
      }
    }
    const persisted = await this.inspect();
    if (persisted.record.contractNumber !== config.number || persisted.record.value !== expectedValue) {
      throw new Error('Nomor/nilai draf kontrak server belum cocok; tanda tangan dihentikan.');
    }
    await readTenderServerPage(this.page, url, this.state);
    if (this.scenario.ekontrak) {
      const completion = new TenderEkontrakPage(this.page, this.state, this.scenario);
      const progress = await completion.complete(onBeforeMutation, onProgress);
      this.state.evidence.contractProgress = progress;
      return {
        ...await this.verify(),
        schedule
      };
    }
    const signing = new ContractSigningPage(this.page);
    await signing.findActiveSigningControl('PPK');
    await onBeforeMutation();
    const signingAction = await signing.sign('PPK');
    return {
      ...await this.verify(),
      schedule,
      signingAction
    };
  }
}
