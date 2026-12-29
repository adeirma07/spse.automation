import path from 'node:path';
import { expect } from '@playwright/test';
import { PokjaApprovalPage } from './pokja-approval.page.js';
import { TrainingSessionPage } from '../training/training-session.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { buildScheduleAnchoredAtEvaluation } from '../../utils/flow-integrity.js';
import { PROCUREMENT_SCHEDULE_STAGES } from '../../utils/procurement-schedule-stages.js';
import { PP_SCHEDULE_STAGES } from '../../utils/pp-workflow.js';

export class OapPpPreparationPage extends PokjaApprovalPage {
  async configurePackage(data) {
    await this.configureProcurementMethod();
    await this.configureBusinessQualification(data.businessQualification);
    await this.configureSchedule(data.schedule);
    await this.configureQualification(data.qualification);
    await this.configureOfferValidity(data.offerValidityDays);
    await this.configureOfferDocuments(data.offerDocument);
    await this.uploadSurveyHargaIfPresent(data.documents.sdp);
    await this.uploadSdpIfPresent(data.sdpNumber, data.documents.sdp);
    await this.sendInvitation(data.invitation, data.documents.invitation);
    await this.uploadMinutes(data.documents.minutes);
    await this.selectProvider(data.provider);
  }

  async uploadSurveyHargaIfPresent(filePath) {
    const surveyLinkSelector = `a[href="/spse/dokumennontender/${this.activePackageId}/surveyharga"]`;
    const surveyLink = this.page.locator(surveyLinkSelector);
    if (await surveyLink.count() === 0) return;
    await surveyLink.click();
    const surveyFile = this.page.locator('#fileupload');
    await surveyFile.waitFor({
      state: 'attached',
      timeout: 30000
    });
    const surveyDialog = this.page.locator('.modal:visible').last();
    await surveyDialog.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const surveyFileName = path.basename(filePath);
    const storedSurvey = surveyDialog.locator('#files tbody tr')
      .filter({ hasText: surveyFileName });
    if (!await storedSurvey.isVisible().catch(() => false)) {
      await surveyFile.dispatchEvent('click');
      await this.page.waitForFunction(() => {
        const input = document.querySelector('#fileupload');
        const jquery = window.jQuery;
        if (!input || !jquery?.fn?.fileupload) return false;
        const pluginData = jquery(input).data() || {};
        return Boolean(pluginData.blueimpFileupload || pluginData.fileupload);
      }, null, { timeout: 30000 });
      await surveyFile.setInputFiles(filePath);
      await storedSurvey.waitFor({
        state: 'visible',
        timeout: 60000
      });
    }
    await this.page.goto(new URL(`/spse/nontender/${this.activePackageId}/edit`, this.page.url()).href, { waitUntil: 'domcontentloaded' });
  }

  async uploadSdpIfPresent(number, documentPath) {
    const documentSelectionRow = this.page.getByText(
      'Dokumen Pemilihan',
      { exact: true }
    ).first().locator('xpath=ancestor::tr[1]');
    if (await documentSelectionRow.count() === 0) return;
    const uploadLink = documentSelectionRow.getByRole('link', {
      name: 'Upload',
      exact: true
    }).first();
    const storedDocument = documentSelectionRow.locator('a.badge[href^="/spse/dokumennontender/"][target="_blank"]');
    if (await storedDocument.count() === 1 && await storedDocument.isVisible()) return;
    if (!await uploadLink.isVisible({ timeout: 3000 }).catch(() => false)) return;
    await this.uploadSdp(number, documentPath);
  }

  async configureSchedule(schedule) {
    const scheduleLink = this.page.locator(
      '#main tr:has(th:has-text("Jadwal Paket")) a'
    ).first();
    await scheduleLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await scheduleLink.press('Enter');
    await this.page.locator('#mulai0').waitFor({
      state: 'visible',
      timeout: 30000
    });
    const detectedCount = await this.page.locator('input[id^="mulai"]').count();
    const stageCount = detectedCount === 5 ? 5 : schedule.stageCount;
    const expectedStages = stageCount === 5
      ? PP_SCHEDULE_STAGES
      : PROCUREMENT_SCHEDULE_STAGES.map(s => s.name);

    const ranges = buildScheduleAnchoredAtEvaluation({
      now: schedule.anchorDate ? new Date(`${schedule.anchorDate}T12:00:00+07:00`) : new Date(),
      timeZone: schedule.timeZone,
      evaluationStageIndex: schedule.evaluationStageIndex,
      stageCount,
      startHour: schedule.startHour,
      endHour: schedule.endHour,
    });
    if (schedule.trainingSessionId) {
      const leadMinutes = schedule.sessionLeadMinutes;
      const clock = new Date(ranges[0].start.getTime() - leadMinutes * 60000);
      const pad = value => String(value).padStart(2, '0');
      const sessionTime = `${pad(clock.getDate())}-${pad(clock.getMonth() + 1)}-${clock.getFullYear()} ${pad(clock.getHours())}:${pad(clock.getMinutes())}`;
      await new TrainingSessionPage(this.page).activateAndSetTime(
        schedule.trainingSessionId,
        sessionTime,
        {
          stageName: 'konfigurasi jadwal paket oleh PP',
          returnUrl: this.page.url(),
        }
      );
      this.scheduleSessionEvidence = {
        sessionId: schedule.trainingSessionId,
        sessionTime,
        firstStageStart: ranges[0].start.toISOString(),
        verifiedAfterReload: true,
      };
    }
    for (let index = 0; index < ranges.length; index++) {
      const actualStageName = await this.readScheduleStageName(index);
      const expectedStageName = expectedStages[index];
      if (actualStageName !== expectedStageName) {
        throw new Error(
          `Urutan tahap jadwal berubah pada baris ${index + 1}. `
          + `Diharapkan "${expectedStageName}", aktual "${actualStageName}".`
        );
      }
      await this.setDateTime(
        this.page.locator(`#mulai${index}`),
        ranges[index].start,
        ranges[index].start.getHours()
      );
      await this.setDateTime(
        this.page.locator(`#akhir${index}`),
        ranges[index].end,
        ranges[index].end.getHours()
      );
    }
    const expectedRanges = await this.validateVisibleSchedule(stageCount);
    await this.clickSave();
    await this.page.getByText(
      'Data jadwal Non Tender telah tersimpan',
      { exact: false }
    ).waitFor({
      state: 'visible',
      timeout: 30000
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    const persistedRanges = await this.validateVisibleSchedule(stageCount);
    expect(persistedRanges, 'Jadwal tersimpan harus sama dengan nilai yang dikirim')
      .toEqual(expectedRanges);
    await this.clickBack();
  }

  async approveIntegrityPact() {
    const publish = this.page.getByRole('button', {
      name: 'Mengumumkan Paket Non Tender',
      exact: true
    });
    if (!await publish.isVisible()) return this.verifyCurrentMemberAlreadyApproved();
    const form = publish.locator('xpath=ancestor::form[1]');
    const action = await form.getAttribute('action');
    if (!action) throw new Error('Form pengumuman PP tidak memiliki action.');
    const endpoint = new URL(action, this.page.url()).href;
    await captureGuideStep(this.page, {
      instruction: 'PP DKI mengumumkan paket dan menyetujui Pakta Integritas',
      target: publish,
      expected: 'Persetujuan tunggal PP tersimpan.'
    });
    const responsePromise = this.page.waitForResponse(r => r.request().method() === 'POST' && r.url() === endpoint);
    await publish.click();
    const response = await responsePromise;
    if (response.status() >= 400) throw new Error(`Pengumuman PP ditolak HTTP ${response.status()}`);
    await this.openAssignedPackage(this.manifest);
    return this.verifyCurrentMemberAlreadyApproved();
  }

  async configureProcurementMethod() {
    if (this.manifest.assignedRole !== 'Pejabat Pengadaan'
      || !['Penunjukan Langsung', 'Pengadaan Langsung'].includes(this.manifest.metodePemilihan)) {
      throw new Error('Persiapan OAP PP membutuhkan Penunjukan Langsung atau Pengadaan Langsung yang ditugaskan ke PP.');
    }
    const categoryLabel = this.manifest.jenisPengadaan === 'Jasa Konsultansi'
      ? process.env.SPSE_CONSULTANCY_CATEGORY || 'Jasa Konsultansi Badan Usaha Non Konstruksi'
      : this.manifest.jenisPengadaan;
    const isDirectProcurement = this.manifest.metodePemilihan === 'Pengadaan Langsung';
    const expectedLabel = `${categoryLabel} - ${this.manifest.metodePemilihan} - Pascakualifikasi`;
    const methodLink = this.page.getByRole('link', { name: / - (Penunjukan|Pengadaan) Langsung - (Pra|Pasca)kualifikasi/i });
    await methodLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    const currentLabel = (await methodLink.innerText()).trim();
    if (!currentLabel.startsWith(expectedLabel)) {
      const methodValues = isDirectProcurement ? {
        'Pengadaan Barang': 'BARANG_PENGADAANL',
        'Pekerjaan Konstruksi': 'KONSTRUKSI_PENGADAANL',
        'Jasa Lainnya': 'JASALAINNY_PENGADAANL',
        'Jasa Konsultansi Badan Usaha Non Konstruksi': 'KONSULTANSI_PENGADAANL',
        'Jasa Konsultansi Badan Usaha Konstruksi': 'KONSULTANSI_KONSTRUKSI_PENGADAANL',
      } : {
        'Pengadaan Barang': 'BARANG_PL',
        'Pekerjaan Konstruksi': 'KONSTRUKSI_PL',
        'Jasa Lainnya': 'JASALAINNY_PL',
        'Jasa Konsultansi Badan Usaha Non Konstruksi': 'KONSULTANSI_PL',
        'Jasa Konsultansi Badan Usaha Konstruksi': 'KONSULTANSI_KONSTRUKSI_PL',
      };
      const methodValue = methodValues[categoryLabel];
      if (!methodValue) throw new Error(`Jenis pengadaan tidak didukung: ${categoryLabel}`);
      const packageUrl = this.page.url();
      await methodLink.press('Enter');
      const category = this.page.locator('#kategoriId');
      await category.waitFor({
        state: 'visible',
        timeout: 15000
      });
      await category.selectOption({ label: categoryLabel });
      const postQualification = this.page.locator(`input[type="radio"][name="pilih"][value="${methodValue}"]:visible`).or(
        this.page.locator('tr:visible').filter({ hasText: new RegExp(`${this.manifest.metodePemilihan}\\s*-\\s*Pascakualifikasi`, 'i') }).locator('input[type="radio"][name="pilih"]')
      ).first();
      await postQualification.check({ force: true });
      await postQualification.dispatchEvent('change');
      await expect(postQualification).toBeChecked();
      const methodForm = this.page.locator('form[action$="/metodesubmit"]').first();
      const saveResponse = this.page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname.endsWith('/metodesubmit'), { timeout: 30000 });
      await methodForm.evaluate(form => form.requestSubmit(form.querySelector('button#simpan, button[name="simpan"]')));
      const response = await saveResponse;
      if (response.status() >= 400) throw new Error(`Metode ditolak HTTP ${response.status()}`);
      await this.page.goto(packageUrl, { waitUntil: 'domcontentloaded' });
    }
    await expect(this.page.getByRole('link', { name: new RegExp(`^${expectedLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i') })).toBeVisible({ timeout: 30000 });
  }

  approvalTable() {
    return this.page.getByText('Status Persetujuan Pejabat Pengadaan', { exact: true }).locator('xpath=following::table[1]');
  }

  async readApprovalRows() {
    return this.approvalTable().locator('tr').evaluateAll(rows => rows.map(row => {
      const link = row.querySelector('a[href*="pst_id="]');
      if (!link) return null;
      return {
        approvalId: new URL(link.href).searchParams.get('pst_id'),
        memberName: link.textContent.trim(),
        text: row.textContent.replace(/\s+/g, ' ').trim(),
        approved: /\d{1,2}\s+\p{L}+\s+\d{4}/u.test(row.textContent) && !!row.cells[1]?.querySelector('.fa-check')
      };
    }).filter(Boolean));
  }

  async verifyCurrentMemberAlreadyApproved() {
    const rows = await this.readApprovalRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].memberName.toLowerCase()).toBe(process.env.SPSE_PP_DISPLAY_NAME.toLowerCase());
    expect(rows[0].approved).toBe(true);
    return {
      ...rows[0],
      memberName: rows[0].memberName,
      verifiedFromServerPage: true,
      verifiedAt: new Date().toISOString(),
      url: this.page.url()
    };
  }
}
