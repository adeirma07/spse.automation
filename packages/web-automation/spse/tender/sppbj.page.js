import { expect } from '@playwright/test';
import { alignTenderScheduleClock } from './schedule-clock.js';
import { assertTenderStageCompletion } from './completion.js';
import {
  sppbjRecord,
  TENDER_FINALIZATION_VERSION,
} from './finalization-evidence.js';
import {
  readTenderServerPage,
  tenderListUrl,
  observationSummary,
  assertTenderUrl,
  submitTenderForm,
  fillTenderFormField,
} from './finalization-server.page.js';

export class TenderSppbjPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  expectedNumber() {
    return this.scenario.sppbj?.number || `027/SPPBJ-QA/${this.state.tenderId}`;
  }

  async alignSppbjScheduleClock(actorReturnUrl) {
    return alignTenderScheduleClock(this.page, this.scenario.packageData?.preparation?.schedule, {
      scheduleKey: 'sppbj',
      fallbackIndex: 10,
      boundary: 'start',
      offsetMinutes: 15,
      upperBoundEnd: true,
      returnUrl: actorReturnUrl,
      missingMessage: 'Jadwal SPPBJ Tender belum tersedia.',
      unavailableMessage: 'Jam kelas QA tidak dapat diverifikasi setelah penyesuaian SPPBJ.',
      notReachedMessage: 'Jam kelas QA belum berada di dalam jendela SPPBJ.',
    });
  }

  async inspect() {
    const winner = this.state.evidence?.winner;
    assertTenderStageCompletion('winner', winner, this.state);
    const snapshot = await readTenderServerPage(this.page, tenderListUrl(this.state), this.state, 'Nomor SPPBJ');
    const record = sppbjRecord(snapshot, {
      number: this.expectedNumber(),
      id: this.state.evidence?.sppbj?.sppbjId,
      provider: winner.winnerName,
    });
    if (!record) return {
      snapshot,
      record: null,
      detail: null,
      detailNumber: null
    };
    const detailUrl = assertTenderUrl(record.detailUrl, this.state);
    const detail = await readTenderServerPage(this.page, detailUrl, this.state);
    const form = this.page.locator('#formSppbj');
    await expect(form).toBeVisible();
    const detailNumber = (await form.locator('input[name="sppbj.sppbj_no"]').inputValue()).trim();
    if (detailNumber !== record.number) {
      throw new Error('Nomor SPPBJ pada formulir detail berbeda dari daftar server.');
    }
    return {
      snapshot,
      record,
      detail,
      detailNumber,
    };
  }

  async verify() {
    const {
      snapshot, record, detail, detailNumber
    } = await this.inspect();
    if (!record) throw new Error('Record SPPBJ pada server belum ditemukan.');
    return {
      baseUrl: this.state.baseUrl,
      packageId: this.state.packageId,
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      winnerName: record.provider,
      sppbjId: record.id,
      sppbjNumber: record.number,
      sppbjSubmitted: true,
      persisted: true,
      verifiedAfterReload: true,
      verificationVersion: TENDER_FINALIZATION_VERSION,
      serverVerification: {
        record: observationSummary(snapshot, record),
        detail: observationSummary(detail, {
          id: record.id,
          number: detailNumber,
        }),
      },
    };
  }

  async run(onBeforeMutation = async () => {}) {
    if (!this.state.tenderId) {
      throw new Error('Manifest belum memiliki identitas tenderId untuk SPPBJ.');
    }
    assertTenderStageCompletion('winner', this.state.evidence?.winner, this.state);
    const listUrl = tenderListUrl(this.state);
    const initial = await this.inspect();
    if (initial.record) return this.verify();

    const schedule = this.scenario.packageData?.preparation?.schedule
      ? await this.alignSppbjScheduleClock(listUrl)
      : {};
    await readTenderServerPage(this.page, listUrl, this.state, 'Nomor SPPBJ');
    const addLink = this.page.getByRole('link', { name: /Tambah SPPBJ/i });
    if (await addLink.count() !== 1) {
      throw new Error('Tautan Tambah SPPBJ pada halaman e-Kontrak tidak tersedia.');
    }
    const detailUrl = assertTenderUrl(await addLink.getAttribute('href'), this.state);
    await readTenderServerPage(this.page, detailUrl, this.state);

    const form = this.page.locator('#formSppbj');
    await expect(form).toBeVisible();
    const expectedNumber = this.expectedNumber();
    const numberInput = form.locator('input[name="sppbj.sppbj_no"]');
    const currentNumber = (await numberInput.inputValue()).trim();
    if (!currentNumber) {
      await numberInput.fill(expectedNumber);
    } else if (currentNumber !== expectedNumber) {
      throw new Error(`Nomor SPPBJ pada formulir (${currentNumber}) berbeda dari konfigurasi (${expectedNumber}).`);
    }

    const fields = this.scenario.sppbj?.fields;
    if (!fields || !Object.keys(fields).length) {
      throw new Error('Data formulir SPPBJ Tender belum dikonfigurasi.');
    }
    for (const [name, value] of Object.entries(fields)) {
      if (!/^sppbj\.[a-z_]+$/.test(name) || name === 'sppbj.sppbj_no' || value == null) {
        throw new Error(`Field SPPBJ tidak valid: ${name}`);
      }
      const input = form.locator(`[name="${name}"]`);
      if (await input.count() === 1) {
        await fillTenderFormField(input, value);
      } else {
        throw new Error(`Field formulir SPPBJ tidak ditemukan pada server: ${name}`);
      }
    }
    const invalidRequired = await form.locator(':invalid').evaluateAll(elements => elements
      .map(element => element.getAttribute('name') || element.id || element.tagName.toLowerCase()));
    if (invalidRequired.length) {
      throw new Error(`Form SPPBJ masih memiliki field wajib/validasi browser yang belum benar: ${[...new Set(invalidRequired)].join(', ')}.`);
    }

    const submitButton = form.locator('button[name="simpan"], button[type="submit"], input[type="submit"]').first();
    await submitTenderForm(this.page, form, submitButton, this.state, onBeforeMutation);
    return {
      ...(await this.verify()),
      schedule,
    };
  }
}

