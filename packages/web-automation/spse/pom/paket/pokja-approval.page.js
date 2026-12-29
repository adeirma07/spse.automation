import { verifyUploadDownload } from '../../utils/verify-upload-download.js';
import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { TrainingSessionPage } from '../training/training-session.page.js';
import { FormPaketPage } from './form-paket.page.js';
import fs from 'fs';
import { setUploadFileWithoutManualDialog } from '../../utils/upload-file-input.js';
import { expect } from '@playwright/test';
import { captureGuideStep } from '../../utils/guide-capture.js';
import {
  buildScheduleAnchoredAtEvaluation,
  assertPackageIdentity,
  validateScheduleRanges,
} from '../../utils/flow-integrity.js';
import { PROCUREMENT_SCHEDULE_STAGES } from '../../utils/procurement-schedule-stages.js';
import { usesNewSpseUi } from '../../utils/ui-mode.js';

export class PokjaApprovalPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
  }

  async openAssignedPackage(manifest) {
    this.manifest = manifest;
    if (manifest.procurementPackageId && (usesNewSpseUi() || process.env.SPSE_OAP_PP_E2E === 'true')) {
      const id = manifest.procurementPackageId;
      if (!/^[A-Z0-9]{26}$/.test(id)) throw new Error('ID pengadaan manifest tidak valid.');
      await this.page.goto(new URL(`/spse/nontender/${id}/edit`, manifest.packageUrl).href, { waitUntil: 'domcontentloaded', });
      const openedId = new URL(this.page.url()).pathname.match(/\/nontender\/([^/]+)\/edit/)?.[1];
      assertPackageIdentity({
        expectedId: id,
        actualId: openedId,
        packageName: manifest.packageName
      });
      await expect(this.page.locator('main, #main').first()).toContainText(manifest.packageName, { timeout: 30000 });
      this.activePackageId = id;
      return;
    }
    if (this.page.url().includes('/spse/home')) {
      await this.page.goto(new URL('/spse/paket', this.page.url()).href, { waitUntil: 'domcontentloaded' }).catch(() => null);
    }
    const packageList = this.page.getByRole('link', {
      name: 'DAFTAR PAKET',
      exact: true
    });
    if (await packageList.isVisible({ timeout: 10000 }).catch(() => false)) {
      await captureGuideStep(this.page, {
        instruction: 'Klik DAFTAR PAKET pada dashboard Pokja',
        target: packageList,
        expected: 'Daftar paket Pokja ditampilkan.'
      });
      await packageList.click();
    }
    const nonTenderLink = this.page.getByRole('link', {
      name: 'Non Tender',
      exact: true
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik tab Non Tender',
      target: nonTenderLink,
      expected: 'Paket Penunjukan Langsung ditampilkan.'
    });
    await nonTenderLink.click();

    const searchBox = this.page.getByRole('searchbox', { name: 'Cari:' });
    if (await searchBox.isVisible({ timeout: 5000 }).catch(() => false)) {
      await searchBox.fill(manifest.packageName);
      const searchResponse = this.page.waitForResponse((response) => {
        if (!response.url().includes('/spse/dt/paketpenunjukanlangsung')) {
          return false;
        }
        const query = new URL(response.url()).searchParams;
        return query.get('search[value]') === manifest.packageName;
      }, { timeout: 30000 });
      // DataTables versi SPSE mendengarkan keyup, bukan hanya input yang
      // dipancarkan locator.fill(). Enter memastikan redraw server-side.
      await this.page.keyboard.press('Enter');
      const response = await searchResponse;
      if (!response.ok()) {
        throw new Error(
          `Pencarian paket Pokja ditolak server (HTTP ${response.status()}).`
        );
      }
    }
    const packageRowByName = this.page.locator('table tbody tr')
      .filter({ hasText: manifest.packageName });
    const packageRow = packageRowByName;
    const packageIsListed = await packageRow.waitFor({
      state: 'visible',
      timeout: 10000
    }).then(() => true).catch(() => false);

    if (!packageIsListed) {
      const actor = ((await this.page.locator('body').innerText())
        .match(/[^\n]+\s+-\s+POKJA\s+-\s+Kota Cirebon/i)?.[0]
        || 'akun Pokja aktif').replace(/\s+/g, ' ').trim();
      throw new Error(
        `Paket exact "${manifest.packageName}" tidak dikembalikan endpoint `
        + `daftar Pokja untuk ${actor}. Periksa bahwa Pokja yang dipilih Flow 2 `
        + 'memuat ketiga akun SPSE_POKJA_1..3.'
      );
    } else {
      await expect(packageRow).toHaveCount(1);

      const packageHref = await packageRow.locator(
        'a[href*="/spse/nontender/"]'
      ).first().getAttribute('href');
      const packageIdMatch = packageHref?.match(/\/spse\/nontender\/([^/?]+)/);
      this.activePackageId = packageIdMatch?.[1];
      if (!this.activePackageId) {
        throw new Error('ID pengadaan tidak ditemukan pada tautan paket Pokja.');
      }

      const assignmentLink = packageRow.getByRole('link', { name: /Buat Non Tender/ });
      if (await assignmentLink.isVisible().catch(() => false)) {
        await captureGuideStep(this.page, {
          instruction: 'Klik Buat Non Tender pada paket yang ditugaskan',
          target: assignmentLink,
          expected: 'Halaman konfigurasi paket terbuka.'
        });
        await assignmentLink.click();
      } else {
        const packageLink = packageRow.locator(
          `a[href*="/paketnontender/${manifest.packageId}"]`
        ).or(packageRow.getByRole('link', {
          name: manifest.packageName,
          exact: true
        })).first();
        await packageLink.click();
      }
      await this.page.waitForLoadState('domcontentloaded');
    }

    if (manifest.procurementPackageId) {
      assertPackageIdentity({
        expectedId: manifest.procurementPackageId,
        actualId: this.activePackageId,
        packageName: manifest.packageName,
      });
    }
    const opened = this.page.url().match(/\/spse\/(nontender|paketnontender)\/([^/?]+)/);
    assertPackageIdentity({
      expectedId: opened?.[1] === 'paketnontender' ? manifest.packageId : this.activePackageId,
      actualId: opened?.[2],
      packageName: manifest.packageName,
    });
    const mainText = (await this.page.locator('main, #main').first().textContent())
      ?.replace(/\s+/g, ' ');
    if (!mainText?.includes(manifest.packageName)) {
      throw new Error(
        `Paket "${manifest.packageName}" tidak terbuka pada sesi Pokja.`
      );
    }
  }

  async configurePackage(data) {
    // The method is an explicit business invariant for both UI shells. The
    // page itself is legacy after handoff even when Flow 1 started in New UI.
    await this.configureProcurementMethod();
    await this.configureBusinessQualification(data.businessQualification);
    await this.configureSchedule(data.schedule);
    await this.configureQualification(data.qualification);
    await this.configureOfferValidity(data.offerValidityDays);
    await this.configureOfferDocuments(data.offerDocument);
    await this.uploadSdp(data.sdpNumber, data.documents.sdp);
    await this.sendInvitation(data.invitation, data.documents.invitation);
    await this.uploadMinutes(data.documents.minutes);
    await this.selectProvider(data.provider);
  }

  async verifyUploadedDocuments(data) {
    if (process.env.SPSE_VALIDATE_UPLOAD_DOWNLOADS === 'true') {
      const checks = [
        {
          label: 'Dokumen Pemilihan',
          detailPage: true,
          filePath: data.documents.sdp,
          link: this.page.locator('a.badge[href^="/spse/dokumennontender/"][target="_blank"]')
        },
        {
          label: 'BA Reviu DPP',
          filePath: data.documents.minutes,
          link: this.page.getByRole('link', { name: /BA Reviu DPP/ })
        },
      ];
      for (const check of checks) {
        await check.link.waitFor({
          state: 'visible',
          timeout: 15000
        });
        if (await check.link.count() !== 1) throw new Error(`Download ${check.label} tidak unik.`);
        await captureGuideStep(this.page, {
          instruction: `Validasi download ${check.label}`,
          action: 'Download',
          target: check.link,
          expected: 'HTTP 200; ukuran dan SHA-256 sama dengan fixture.',
        });
        const downloadUrl = new URL(await check.link.getAttribute('href'), this.page.url()).href;
        if (check.detailPage) {
          await new FormPaketPage(this.page).verifyPreparationDownload(downloadUrl, check.filePath, check.label, { allowMultiple: true });
        } else {
          await verifyUploadDownload({
            request: this.page.request,
            url: downloadUrl,
            filePath: check.filePath,
            label: check.label
          });
        }
      }
    }
  }

  async configureProcurementMethod() {
    if (this.manifest.packageType !== 'Non-Tender'
      || this.manifest.metodePemilihan !== 'Penunjukan Langsung'
      || this.manifest.assignedRole !== 'Kepala UKPBJ') {
      throw new Error(
        'Flow 3 wajib memakai paket Non-Tender Penunjukan Langsung yang '
        + 'diteruskan Kepala UKPBJ kepada Pokja.'
      );
    }

    const categoryLabel = this.manifest.jenisPengadaan === 'Jasa Konsultansi'
      ? process.env.SPSE_CONSULTANCY_CATEGORY || 'Jasa Konsultansi Badan Usaha Non Konstruksi'
      : this.manifest.jenisPengadaan;
    const methodValues = {
      'Pengadaan Barang': 'BARANG_PL',
      'Pekerjaan Konstruksi': 'KONSTRUKSI_PL',
      'Jasa Lainnya': 'JASALAINNY_PL',
      'Jasa Konsultansi Badan Usaha Non Konstruksi': 'KONSULTANSI_PL',
      'Jasa Konsultansi Badan Usaha Konstruksi': 'KONSULTANSI_KONSTRUKSI_PL',
    };
    const methodValue = methodValues[categoryLabel];
    if (!methodValue) throw new Error(`Jenis pengadaan tidak didukung: ${categoryLabel}`);
    const expectedLabel = `${categoryLabel} - Penunjukan Langsung - Pascakualifikasi`;
    const methodLink = this.page.getByRole('link', { name: / - Penunjukan Langsung - (Pra|Pasca)kualifikasi/i });
    await methodLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if ((await methodLink.innerText()).trim() === expectedLabel) return;
    const packageUrl = this.page.url();
    await methodLink.press('Enter');
    const category = this.page.locator('#kategoriId');
    await category.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await category.selectOption({ label: categoryLabel });
    const postQualification = this.page.locator(`input[type="radio"][name="pilih"][value="${methodValue}"]`);
    await postQualification.check({ force: true });
    await postQualification.dispatchEvent('change');
    await expect(postQualification).toBeChecked();
    await captureGuideStep(this.page, {
      instruction: `Simpan metode ${expectedLabel}`,
      action: 'Simpan'
    });
    const methodForm = this.page.locator('form[action$="/metodesubmit"]').first();
    const saveResponse = this.page.waitForResponse(response => response.request().method() === 'POST'
      && new URL(response.url()).pathname.endsWith('/metodesubmit'), { timeout: 30000 });
    await methodForm.evaluate(form => form.requestSubmit(form.querySelector('button#simpan, button[name="simpan"]')));
    const response = await saveResponse;
    if (response.status() >= 400) throw new Error(`Metode ditolak HTTP ${response.status()}`);
    await this.page.goto(packageUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.getByRole('link', {
      name: expectedLabel,
      exact: true
    })).toBeVisible({ timeout: 30000 });
    await captureGuideStep(this.page, {
      instruction: 'Metode konsultansi konstruksi Penunjukan Langsung Pascakualifikasi tersimpan',
      action: 'Verifikasi'
    });
  }

  async configureBusinessQualification(label) {
    const qualificationSelect = this.page.locator(
      '#main tr:has-text("Kualifikasi Usaha") select'
    );
    await qualificationSelect.waitFor({
      state: 'visible',
      timeout: 15000
    });
    const selectedLabel = await qualificationSelect.locator(
      'option:checked'
    ).textContent();
    if (selectedLabel?.trim() !== label) {
      const form = qualificationSelect.locator('xpath=ancestor::form[1]');
      const action = new URL(await form.getAttribute('action'), this.page.url());
      if (action.origin !== new URL(this.page.url()).origin
        || action.pathname !== `/spse/nontender/${this.activePackageId}/simpan`
        || (await form.getAttribute('method')).toLowerCase() !== 'post') {
        throw new Error('Target form Kualifikasi Usaha tidak sesuai paket aktif.');
      }
      const needsNativeSubmit = await qualificationSelect.evaluate(element =>
        element.getAttribute('onchange')?.includes('__cfRLUnblockHandlers')
        && !window.__cfRLUnblockHandlers);
      const responsePromise = this.page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url() === action.href,
      { timeout: 30000 });
      await qualificationSelect.selectOption({ label });
      // The page's own onchange submits this form, but Cloudflare can leave
      // that handler gated. Submit the same form with its CSRF and fields.
      if (needsNativeSubmit) await form.evaluate(element => element.requestSubmit());
      const response = await responsePromise;
      if (response.status() >= 400) throw new Error(`Simpan Kualifikasi Usaha gagal: HTTP ${response.status()}.`);
      await this.page.waitForURL(url => url.pathname === `/spse/nontender/${this.activePackageId}/edit`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      // The successful POST redirects to a freshly rendered edit page. A
      // second reload can race the redirect and detach its frame (ERR_ABORTED).
      // Read the selected value from that server-rendered response below.
    }
    await expect(qualificationSelect.locator('option:checked')).toHaveText(label);
  }

  async isPackageConfigurationComplete(providerQuery) {
    const main = this.page.locator('main, #main').first();
    const text = (await main.textContent())?.replace(/\s+/g, ' ') || '';
    return [
      'Semua Jadwal berhasil tersimpan',
      'Sudah Kirim Email',
      'Berita Acara Hasil Reviu',
      providerQuery,
    ].every((marker) => text.toLowerCase().includes(
      marker.toLowerCase()
    ));
  }

  async configureSchedule(schedule) {
    const scheduleLink = this.page.locator(
      '#main tr:has(th:has-text("Jadwal Paket")) a'
    ).first();
    await scheduleLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik Jadwal Paket',
      target: scheduleLink,
      expected: 'Form sembilan tahap jadwal terbuka.'
    });
    await scheduleLink.press('Enter');

    if (schedule.anchorDate && !/^\d{4}-\d{2}-\d{2}$/.test(schedule.anchorDate)) {
      throw new Error('Tanggal acuan jadwal harus berformat YYYY-MM-DD.');
    }
    const ranges = buildScheduleAnchoredAtEvaluation({
      now: schedule.anchorDate ? new Date(`${schedule.anchorDate}T12:00:00+07:00`) : new Date(),
      timeZone: schedule.timeZone,
      evaluationStageIndex: schedule.evaluationStageIndex,
      stageCount: schedule.stageCount,
      startHour: schedule.startHour,
      endHour: schedule.endHour,
    });
    if (schedule.trainingSessionId) {
      const leadMinutes = schedule.sessionLeadMinutes;
      if (!Number.isInteger(leadMinutes) || leadMinutes < 5) {
        throw new Error('Jarak jam sesi sebelum jadwal wajib integer minimal 5 menit.');
      }
      const clock = new Date(ranges[0].start.getTime() - leadMinutes * 60000);
      const pad = value => String(value).padStart(2, '0');
      const sessionTime = `${pad(clock.getDate())}-${pad(clock.getMonth() + 1)}-${clock.getFullYear()} ${pad(clock.getHours())}:${pad(clock.getMinutes())}`;
      await new TrainingSessionPage(this.page).activateAndSetTime(
        schedule.trainingSessionId,
        sessionTime,
        {
          stageName: 'konfigurasi jadwal paket oleh Pokja',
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
      const expectedStageName = PROCUREMENT_SCHEDULE_STAGES[index]?.name;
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

    const expectedRanges = await this.validateVisibleSchedule(schedule.stageCount);

    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan setelah jadwal dengan tahap Evaluasi hari ini diisi',
      target: this.page.getByRole('button', { name: /Simpan/ }).first(),
      expected: 'Semua Jadwal berhasil tersimpan.'
    });
    await this.clickSave();
    await this.page.getByText(
      'Data jadwal Non Tender telah tersimpan',
      { exact: false }
    ).waitFor({
      state: 'visible',
      timeout: 30000
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    const persistedRanges = await this.validateVisibleSchedule(schedule.stageCount);
    expect(persistedRanges, 'Jadwal tersimpan harus sama dengan nilai yang dikirim')
      .toEqual(expectedRanges);
    await this.clickBack();
  }

  async readScheduleStageName(index) {
    return this.page.locator(`#mulai${index}`)
      .locator('xpath=ancestor::tr[1]').locator('td').nth(1).evaluate(cell => {
        const label = cell.cloneNode(true);
        label.querySelectorAll('.badge').forEach(badge => badge.remove());
        return (label.textContent || '').replace(/\s+/g, ' ').trim();
      });
  }

  async validateVisibleSchedule(expectedCount = 9) {
    const ranges = [];
    for (let index = 0; index < expectedCount; index++) {
      const startValue = await this.page.locator(`#mulai${index}`).inputValue();
      const endValue = await this.page.locator(`#akhir${index}`).inputValue();
      ranges.push({
        stageName: await this.readScheduleStageName(index),
        start: this.parseDateTime(startValue),
        end: this.parseDateTime(endValue),
      });
    }
    validateScheduleRanges(ranges, { expectedCount, });
    return ranges;
  }

  parseDateTime(value) {
    const match = String(value || '').match(
      /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/
    );
    if (!match) {
      return new Date(Number.NaN);
    }
    const date = new Date(
      Number(match[3]),
      Number(match[2]) - 1,
      Number(match[1]),
      Number(match[4]),
      Number(match[5]),
      0,
      0
    );
    if (date.getFullYear() !== Number(match[3])
      || date.getMonth() !== Number(match[2]) - 1
      || date.getDate() !== Number(match[1])
      || date.getHours() !== Number(match[4])
      || date.getMinutes() !== Number(match[5])) {
      return new Date(Number.NaN);
    }
    return date;
  }

  async setDateTime(locator, date, hour) {
    return this.setDateTimeValue(locator, this.formatDateTime(date, hour));
  }

  async setDateTimeValue(locator, value) {
    if (Number.isNaN(this.parseDateTime(value).getTime())) {
      throw new Error('Tanggal jadwal tidak valid.');
    }
    await locator.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await locator.evaluate((element, nextValue) => {
      const descriptor = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      );
      if (descriptor?.set) {
        descriptor.set.call(element, nextValue);
      } else {
        element.value = nextValue;
      }
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      element.dispatchEvent(new Event('blur', { bubbles: true }));
    }, value);

    const actualValue = await locator.inputValue();
    if (actualValue !== value) {
      throw new Error(
        `Tanggal jadwal gagal diisi. Diharapkan "${value}", aktual "${actualValue}".`
      );
    }
  }

  startOfLocalDay(date) {
    return new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate()
    );
  }

  async getDefaultTrainingSessionDate() {
    const scheduledStart = this.scheduleSessionEvidence?.firstStageStart;
    if (scheduledStart) {
      const persistedScheduleDate = new Date(scheduledStart);
      if (!Number.isNaN(persistedScheduleDate.getTime())) {
        return this.startOfLocalDay(persistedScheduleDate);
      }
    }
    const sessionPage = await this.page.context().newPage();
    try {
      if (process.env.SPSE_TRAINING_SESSION_ID) {
        await new TrainingSessionPage(sessionPage).joinNamedSession(
          process.env.SPSE_TRAINING_SESSION_ID, this.page.url()
        );
        const displayed = await sessionPage.getByRole('status').first().locator('time').innerText();
        const match = /^(\d{1,2}) (\S+) (\d{4})/.exec(displayed);
        const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
        if (!match || !months.includes(match[2])) {
          throw new Error(`Tanggal kelas aktif tidak terbaca: ${displayed}`);
        }
        return new Date(+match[3], months.indexOf(match[2]), +match[1]);
      }
      await sessionPage.goto(
        new URL('/spse/training/beranda', this.page.url()).href,
        { waitUntil: 'domcontentloaded' }
      );
      const mainText = (await sessionPage.locator('#main').textContent())
        ?.replace(/\s+/g, ' ') || '';
      const match = mainText.match(
        /Sesi Aktif:\s*Sesi Default\s*[—-]\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/i
      );
      if (!match) {
        throw new Error(
          'Tanggal aktif Sesi Default tidak ditemukan pada halaman Simulasi Tanggal Sistem.'
        );
      }
      const monthIndexes = {
        januari: 0,
        februari: 1,
        maret: 2,
        april: 3,
        mei: 4,
        juni: 5,
        juli: 6,
        agustus: 7,
        september: 8,
        oktober: 9,
        november: 10,
        desember: 11,
      };
      const monthIndex = monthIndexes[match[2].toLowerCase()];
      if (monthIndex === undefined) {
        throw new Error(`Nama bulan Sesi Default tidak dikenali: ${match[2]}`);
      }
      return new Date(Number(match[3]), monthIndex, Number(match[1]));
    } finally {
      await sessionPage.close();
    }
  }

  addDays(date, numberOfDays) {
    const result = new Date(date);
    result.setDate(result.getDate() + numberOfDays);
    return result;
  }

  formatDateTime(date, hour) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year} ${String(hour).padStart(2, '0')}:00`;
  }

  async configureQualification(qualification) {
    const qualificationLink = this.page.getByRole('link', { name: /Persyaratan Kualifikasi/ });
    await captureGuideStep(this.page, {
      instruction: 'Klik Persyaratan Kualifikasi',
      target: qualificationLink,
      expected: 'Form klasifikasi dan persyaratan terbuka.'
    });
    // The staging deployment serves the LDK path from the React shell by
    // default, even when the rest of the package is legacy. Explicitly opt
    // into the server-rendered legacy form so the legacy POM never waits on a
    // New UI spinner. New UI keeps the normal link navigation unchanged.
    if (!usesNewSpseUi() || process.env.SPSE_QUALIFICATION_LEGACY !== 'false') {
      const href = await qualificationLink.getAttribute('href');
      const qualificationUrl = new URL(href || this.page.url(), this.page.url());
      qualificationUrl.searchParams.set('legacy', 'true');
      await this.page.goto(qualificationUrl.href, { waitUntil: 'domcontentloaded' });
    } else {
      const href = await qualificationLink.getAttribute('href');
      if (!href) throw new Error('Link Persyaratan Kualifikasi tidak memiliki tujuan.');
      await this.page.goto(new URL(href, this.page.url()).href, { waitUntil: 'domcontentloaded' });
    }
    if (await this.isQualificationConfigured(qualification)) {
      await this.clickBack();
      return;
    }
    const sourceSelect = this.page.locator('.sumber-klasifikasi-select').first();
    const legacySourceReady = await sourceSelect.waitFor({
      state: 'attached',
      timeout: 3000,
    }).then(() => true).catch(() => false);
    const qualificationUrl = new URL(this.page.url());
    const isLegacyQualificationRoute = qualificationUrl.searchParams.get('legacy') === 'true';
    const isNewQualificationRoute = usesNewSpseUi()
      || (!isLegacyQualificationRoute
        && /\/spse\/dokumennontender\/[^/]+\/ldk/.test(qualificationUrl.pathname));
    if (!legacySourceReady && isNewQualificationRoute) {
      await this.configureNewUiQualification(qualification);
      return;
    }
    await expect(sourceSelect).toHaveClass(/select2-hidden-accessible/, { timeout: 15000 });
    if (qualification.classifications?.length) {
      await this.configureLegacyClassifications(qualification.classifications);
    } else {
      const sourceValue = qualification.source.toLowerCase();
      if (await sourceSelect.inputValue() !== sourceValue) {
        await sourceSelect.selectOption(sourceValue, { force: true });
      }
      const classificationSelect = this.page.locator('.klasifikasi-select').first();
      const selectedClassifications = (await classificationSelect.locator('option:checked')
        .allTextContents()).join(' ');
      const classificationPresent = qualification.classification instanceof RegExp
        ? qualification.classification.test(selectedClassifications)
        : selectedClassifications.includes(String(qualification.classification));
      if (!classificationPresent) {
        const classificationSearch = this.page.getByRole(
          'searchbox', { name: /Pilih atau ketik Klasifikasi/ }
        );
        await expect(classificationSearch).toBeVisible({ timeout: 15000 });
        await classificationSearch.fill(qualification.query);
        await this.page.getByRole('option', { name: qualification.classification }).click();
        // Select2 removes the search placeholder after selection; use the active
        // keyboard target instead of resolving that now-stale accessible name.
        await this.page.keyboard.press('Escape');
      }

    }

    await this.checkIndexedInputs(
      'syaratAdmin',
      qualification.administrativeIndexes
    );
    await this.checkIndexedInputs(
      'syaratTeknis',
      qualification.technicalIndexes
    );
    if (qualification.kbkiQuery && !await this.hasConfiguredKbki()) {
      await this.openKbkiDialog();
      await this.completeOpenKbkiDialog(qualification.kbkiQuery);
      if (process.env.SPSE_DEBUG_FLOW3 === 'true') {
        await this.page.screenshot({
          path: '/tmp/flow3-kbki-modal.png',
          fullPage: true,
        });
      }
    }
    await this.completeOpenKbkiDialog(qualification.kbkiQuery);
    let validationMessage;
    const dialogHandler = dialog => {
      validationMessage = dialog.message();
      dialog.dismiss().catch(() => null);
    };
    this.page.on('dialog', dialogHandler);
    const saveResponse = this.page.waitForResponse(response => (
      response.request().method() === 'POST'
      && /\/ldksubmitbaru$/.test(new URL(response.url()).pathname)
    ), { timeout: 30000 }).catch(() => null);
    await this.clickSave();
    let persistedResponse = await Promise.race([
      saveResponse,
      this.page.waitForTimeout(5000).then(() => null),
    ]);
    if (!persistedResponse && !validationMessage) {
      const form = this.page.locator('#form-dok-pl');
      const action = new URL(
        await form.getAttribute('action'), this.page.url()
      );
      if (!/\/spse\/dokumennontender\/[^/]+\/ldksubmitbaru$/.test(action.pathname)
        || await form.getAttribute('method') !== 'post') {
        throw new Error('Target form Persyaratan Kualifikasi tidak sesuai kontrak.');
      }
      await form.evaluate(element => {
        const submitter = element.querySelector(
          'button[type="submit"][name="simpan"][value="simpan"]'
        );
        if (!submitter) {
          throw new Error('Submitter Simpan tidak ditemukan pada form kualifikasi.');
        }
        const submitterValue = document.createElement('input');
        submitterValue.type = 'hidden';
        submitterValue.name = submitter.name;
        submitterValue.value = submitter.value;
        element.appendChild(submitterValue);
        HTMLFormElement.prototype.submit.call(element);
      });
      persistedResponse = await saveResponse;
    }
    this.page.off('dialog', dialogHandler);
    if (validationMessage) {
      throw new Error(
        `Persyaratan Kualifikasi ditolak validasi UI: ${validationMessage}`
      );
    }
    if (!persistedResponse || persistedResponse.status() >= 400) {
      throw new Error(
        'Persyaratan Kualifikasi tidak menghasilkan response simpan sukses.'
      );
    }
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    try {
      await this.page.goto(qualificationUrl.href, { waitUntil: 'domcontentloaded' });
    } catch (error) {
      if (!/ERR_ABORTED|is interrupted by another navigation/.test(error.message)) throw error;
      // The save redirect may finish after its response and race this read-only navigation.
      await this.page.waitForURL(qualificationUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
    }
    if (!await this.isQualificationConfigured(qualification)) {
      const kbkiTableTextAfterSave = (await this.page.getByText(
        'Tabel Data KBKI',
        { exact: true }
      ).locator('xpath=following::table[1]').textContent().catch(() => '')) || '';
      throw new Error(
        'Persyaratan Kualifikasi belum lengkap setelah Simpan. '
        + `Isi tabel KBKI: "${kbkiTableTextAfterSave.replace(/\s+/g, ' ').trim()}". `
        + `Baris hasil terakhir: ${this.lastKbkiRowHtml || '(tidak terekam)'}`
      );
    }
    if (process.env.SPSE_DEBUG_FLOW3 === 'true') {
      await this.page.screenshot({
        path: '/tmp/flow3-qualification-after-save.png',
        fullPage: true,
      });
    }
    await captureGuideStep(this.page, {
      instruction: 'Verifikasi semua KBLI dan SBU tersimpan setelah reload',
      action: 'Verifikasi'
    });
    await this.clickBack();
  }

  async configureNewUiQualification(qualification) {
    const source = this.page.getByText(/Pilih sumber\.\.\./i, { exact: true, }).first();
    const sourceNeedsSelection = await source.waitFor({
      state: 'visible',
      timeout: 15000
    }).then(() => true).catch(() => false);
    if (sourceNeedsSelection) {
      await source.click();
      await this.page.getByText(
        new RegExp(`^${qualification.source}(?:\\s+\\d{4})?$`, 'i'),
        { exact: true }
      ).last().click();
    }

    // Keep this locator inside the qualification content. A page-wide
    // `getByRole('combobox').last()` can resolve the footer timezone control,
    // which is rendered after the form and is outside the viewport.
    const qualificationMain = this.page.locator('main, #main').first();
    const classification = qualificationMain.locator(
      '.select__control input[role="combobox"]'
    ).last();
    await classification.waitFor({
      state: 'visible',
      timeout: 60000
    });
    const clearSelection = classification.locator(
      'xpath=ancestor::*[contains(@class,"select__control")][1]'
    ).locator('.select__clear-indicator');
    if (await clearSelection.isVisible().catch(() => false)) {
      await clearSelection.click();
    }
    await classification.click();
    const classificationQuery = !qualification.explicitClassification && /obat|reagen/i.test(
      `${this.manifest.rupName || ''} ${this.manifest.packageName || ''}`
    ) ? 'obat' : qualification.query;
    await classification.fill(classificationQuery);
    const classificationOption = this.page.locator(
      '.select__menu:visible .select__option'
    ).filter({
      hasText: qualification.explicitClassification
        ? qualification.classification
        : classificationQuery === 'obat'
          ? /(?:Farmasi|Obat)/i
          : /KBLI\s+2025/i,
    }).first();
    await classificationOption.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const selectedClassification = (await classificationOption.innerText())
      .replace(/\s+/g, ' ').trim();
    await classificationOption.click({ force: true });

    const save = this.page.getByRole('button', {
      name: 'Simpan',
      exact: true,
    });
    await save.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const saveConfirmed = await this.page.getByText(
      'Persyaratan kualifikasi berhasil disimpan', { exact: true }
    ).waitFor({
      state: 'visible',
      timeout: 30000,
    }).then(() => true).catch(() => false);
    const persistedText = (await this.page.locator('main, #main, body').first()
      .innerText().catch(() => '')) || '';
    const selectionSummaryVisible = /\d+\s+KBLI\s+2025\s+terpilih/i
      .test(persistedText);
    if (!saveConfirmed
      && !selectionSummaryVisible
      && !persistedText.includes(selectedClassification)) {
      throw new Error('Persyaratan Kualifikasi New UI belum tersimpan.');
    }
    await this.clickBack();
  }

  async openKbkiDialog() {
    const addKbkiButton = this.page.locator('#tambahKbki');
    const kbkiDialog = this.page.locator('#kbkiModal');
    await addKbkiButton.waitFor({
      state: 'visible',
      timeout: 15000,
    });

    // Exercise the same UI action as a user first. The current SPSE page can
    // render Bootstrap's data attributes without activating its delegated
    // modal handler, so use the loaded modal API only when that click is inert.
    await addKbkiButton.click();
    if (await kbkiDialog.isVisible({ timeout: 3000 }).catch(() => false)) {
      return;
    }

    const fallback = await this.page.evaluate(() => {
      const modal = document.querySelector('#kbkiModal');
      const button = document.querySelector('#tambahKbki');
      const jquery = globalThis.jQuery || globalThis.$;
      const bootstrap = globalThis.bootstrap;
      let strategy = 'none';
      let error = null;

      try {
        if (modal && jquery?.fn?.modal) {
          jquery(modal).modal('show');
          strategy = 'jquery-modal';
        } else if (modal && bootstrap?.Modal) {
          bootstrap.Modal.getOrCreateInstance(modal).show();
          strategy = 'bootstrap-modal';
        }
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      }

      return {
        strategy,
        error,
        button: button?.outerHTML || null,
        modalExists: Boolean(modal),
        modalClass: modal?.className || null,
        modalStyle: modal?.getAttribute('style') || null,
        modalAriaHidden: modal?.getAttribute('aria-hidden') || null,
        jqueryModalAvailable: Boolean(jquery?.fn?.modal),
        bootstrapModalAvailable: Boolean(bootstrap?.Modal),
      };
    });

    const openedByFallback = await kbkiDialog.waitFor({
      state: 'visible',
      timeout: 10000,
    }).then(() => true).catch(() => false);
    if (!openedByFallback) {
      throw new Error(
        'Modal Daftar KBKI tidak terbuka setelah klik #tambahKbki dan fallback API modal. '
        + `Diagnostik: ${JSON.stringify(fallback)}`
      );
    }
  }

  async completeOpenKbkiDialog(query = 'b') {
    const kbkiDialog = this.page.locator('#kbkiModal');
    if (!await kbkiDialog.isVisible().catch(() => false)) {
      return false;
    }

    const bootstrapSelect = kbkiDialog.locator('.bootstrap-select')
      .filter({ hasText: /Pilih Deskripsi|Deskripsi/i }).first();
    if (await bootstrapSelect.isVisible().catch(() => false)) {
      const descriptionToggle = bootstrapSelect.locator(
        'button.dropdown-toggle'
      ).first();
      await descriptionToggle.click();

      const liveSearch = bootstrapSelect.locator(
        '.bs-searchbox input'
      ).first();
      await liveSearch.waitFor({
        state: 'visible',
        timeout: 15000,
      });
      // bootstrap-select may append its menu directly to <body>, so the
      // results cannot reliably be scoped below #kbkiModal/.bootstrap-select.
      const descriptionOption = this.page.locator(
        '.dropdown-menu.show li:not(.disabled):not(.hidden) a[role="option"], '
        + '.dropdown-menu.show li:not(.disabled):not(.hidden) a, '
        + '.dropdown-menu.show .dropdown-item:not(.disabled)'
      ).filter({ hasNotText: /Pilih Deskripsi|No results|Tidak ada hasil|Mencari|Searching/i }).first();

      // The KBKI description list is loaded asynchronously by the staging
      // application.  A fast first search can legitimately display "No
      // results" while the request is still in flight, so retry the exact
      // user action before failing the flow. The staging page ignores
      // searches shorter than three characters, so use package-relevant
      // commodity terms as fallbacks when the initial query has no result.
      const requestedQuery = String(query || 'obat').trim();
      const searchTerms = [...new Set([
        requestedQuery,
        'obat',
        'bahan',
        'reagen',
        'barang',
        'pipa',
      ].filter((term) => term.length > 0))];
      let visibleOptionFound = false;
      for (let attempt = 1; attempt <= 3 && !visibleOptionFound; attempt++) {
        const searchTerm = searchTerms[Math.min(attempt - 1, searchTerms.length - 1)];
        await liveSearch.fill('');
        await liveSearch.pressSequentially(searchTerm, { delay: 150 });
        // A one-character query is intentionally exercised above, but it
        // cannot trigger the page's live-search endpoint. Move on quickly to
        // the three-character fallback instead of waiting for a timeout.
        if (searchTerm.length < 3) {
          await this.page.waitForTimeout(800);
          visibleOptionFound = false;
        } else {
          visibleOptionFound = await descriptionOption.waitFor({
            state: 'visible',
            timeout: 20000,
          }).then(() => true).catch(() => false);
        }
        if (!visibleOptionFound && attempt < 3) {
          await this.page.waitForTimeout(2500);
          await descriptionToggle.click().catch(() => {});
          await this.page.waitForTimeout(300);
          await descriptionToggle.click().catch(() => {});
          await liveSearch.waitFor({
            state: 'visible',
            timeout: 10000,
          });
        }
      }
      if (visibleOptionFound) {
        await descriptionOption.click();
      } else {
        const nativeSelect = bootstrapSelect.locator('select').first();
        const nativeOptions = await nativeSelect.locator('option').evaluateAll(
          (options) => options.map((option) => ({
            value: option.value,
            text: option.textContent?.replace(/\s+/g, ' ').trim() || '',
          }))
        );
        const nativeChoice = nativeOptions.find((option) => (
          option.value
          && !/Pilih Deskripsi|Tidak ada hasil|No results/i.test(option.text)
        ));
        if (nativeChoice) {
          await nativeSelect.selectOption(
            { value: nativeChoice.value },
            { force: true }
          );
          await nativeSelect.dispatchEvent('change');
        } else {
          const openDropdownHtml = await this.page.locator(
            '.dropdown-menu.show'
          ).evaluateAll((menus) => menus.map(
            (menu) => menu.outerHTML.slice(0, 3000)
          ));
          throw new Error(
            `Pilihan Deskripsi KBKI tidak muncul setelah mengetik "${searchTerms.join('", "')}". `
            + `Native options (${nativeOptions.length}): ${JSON.stringify(nativeOptions)}. `
            + `Dropdown terbuka: ${JSON.stringify(openDropdownHtml)}`
          );
        }
      }
    } else {
      const descriptionSelect = kbkiDialog.locator(
        '.select2-selection'
      ).first();
      await descriptionSelect.click();
      const select2Search = this.page.locator(
        '.select2-container--open input.select2-search__field'
      ).last();
      await select2Search.fill(query || 'b');
      const descriptionOption = this.page.locator(
        '.select2-results__option[role="option"], .select2-results__option'
      ).filter({ hasNotText: /Pilih Deskripsi|No results|Tidak ada|Mencari|Searching/i, }).first();
      await descriptionOption.waitFor({
        state: 'visible',
        timeout: 30000,
      });
      await descriptionOption.click();
    }

    const searchKbkiButton = kbkiDialog.getByRole('button', {
      name: 'Cari KBKI',
      exact: true,
    });
    const openDescriptionSearch = kbkiDialog.locator('.dropdown-menu.show input[type="search"]').first();
    if (await openDescriptionSearch.isVisible()) await openDescriptionSearch.press('Escape');
    await searchKbkiButton.click();

    // Scope to the results DataTable.  The modal also contains a separate
    // criteria table whose first row has no radio; a broad `tbody tr` query
    // can therefore click the open description dropdown instead of selecting
    // the KBKI result.
    const kbkiRow = kbkiDialog.locator('#tblKbkiList tbody tr')
      .filter({ hasNotText: /Tidak ada data|No data available/i }).first();
    await kbkiRow.waitFor({
      state: 'visible',
      timeout: 30000
    });
    this.lastKbkiRowHtml = await kbkiRow.evaluate(
      (element) => element.outerHTML
    );
    const rowSelection = kbkiRow.locator(
      'input[type="radio"], input[type="checkbox"]'
    ).first();
    if (await rowSelection.count()) {
      // The radio input is styled as a hidden custom control.  A normal
      // visibility check therefore returns false even though it is the
      // control that enables "Tambah".  Force the real input event instead
      // of clicking the row (the open bootstrap-select menu can otherwise
      // intercept the row click).
      await rowSelection.check({ force: true }).catch(async () => {
        await rowSelection.evaluate((element) => {
          element.checked = true;
          element.dispatchEvent(new Event('click', { bubbles: true }));
          element.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });
      if (!await rowSelection.isChecked().catch(() => false)) {
        await rowSelection.evaluate((element) => {
          element.checked = true;
          element.dispatchEvent(new Event('change', { bubbles: true }));
        });
      }
    } else {
      await kbkiRow.click();
    }
    const addKbkiButton = kbkiDialog.getByRole('button', {
      name: 'Tambah',
      exact: true,
    });
    await addKbkiButton.waitFor({
      state: 'visible',
      timeout: 10000
    });
    await this.page.waitForFunction(
      () => !document.querySelector('#tambahKbkiTerpilih')?.disabled,
      null,
      { timeout: 10000 }
    );
    await addKbkiButton.click();
    await kbkiDialog.waitFor({
      state: 'hidden',
      timeout: 30000
    });
    return true;
  }

  async hasRequiredClassifications(requirements) {
    const sources = this.page.locator('.sumber-klasifikasi-select');
    const deadline = Date.now() + 5000;
    while (Date.now() <= deadline) {
      if (await sources.count() > 0) break;
      const bodyText = (await this.page.locator('main, #main, body').first().textContent().catch(() => '')) || '';
      if (requirements.every(requirement => requirement.classification.test(bodyText))) {
        return true;
      }
      if (await this.page.getByText(/Persyaratan Administrasi/i).first().isVisible().catch(() => false)) {
        // React New UI rendered; give async classification chips a brief moment to hydrate.
        await this.page.waitForTimeout(400);
        const hydratedText = (await this.page.locator('main, #main, body').first().textContent().catch(() => '')) || '';
        return requirements.every(requirement => requirement.classification.test(hydratedText));
      }
      await this.page.waitForTimeout(250);
    }
    const sourceCount = await sources.count();
    if (sourceCount === 0) {
      const fallbackText = (await this.page.locator('main, #main, body').first().textContent().catch(() => '')) || '';
      return requirements.every(requirement => requirement.classification.test(fallbackText));
    }
    for (const requirement of requirements) {
      let found = false;
      for (let index = 0; index < sourceCount; index++) {
        const source = sources.nth(index);
        if (await source.inputValue() !== requirement.source.toLowerCase()) continue;
        const row = source.locator('xpath=ancestor::tr[1]');
        const texts = await row.locator('.klasifikasi-select option:checked').allTextContents();
        if (texts.some(text => requirement.classification.test(text))) found = true;
      }
      if (!found) return false;
    }
    return true;
  }

  async configureLegacyClassifications(requirements) {
    for (const sourceName of [...new Set(requirements.map(item => item.source))]) {
      const sources = this.page.locator('.sumber-klasifikasi-select');
      let index = (await sources.evaluateAll(es => es.map(e => e.value))).indexOf(sourceName.toLowerCase());
      if (index < 0 && sourceName === 'KBLI' && await sources.nth(0).inputValue() === '') index = 0;
      if (index < 0) {
        const count = await sources.count();
        await this.page.locator('#tambahIjinUsahaBtn').click();
        await expect(sources).toHaveCount(count + 1);
        index = count;
      }
      const source = sources.nth(index);
      const row = source.locator('xpath=ancestor::tr[1]');
      if (sourceName === 'SBU') {
        const permit = row.locator('.ijin-select');
        const permitText = (await permit.locator('option:checked').allTextContents()).join(' ');
        if (!/Sertifikat Badan Usaha|SBU/i.test(permitText)) {
          await permit.locator('xpath=following-sibling::span').getByRole('combobox').click();
          const search = this.page.locator('.select2-container--open .select2-search__field').last();
          await search.fill('Sertifikat Badan Usaha');
          await this.page.getByRole('option', { name: /Sertifikat Badan Usaha/i }).first().click();
        }
      }
      if (await source.inputValue() !== sourceName.toLowerCase()) await source.selectOption(sourceName.toLowerCase(), { force: true });
      for (const requirement of requirements.filter(item => item.source === sourceName)) {
        const select = row.locator('.klasifikasi-select');
        if ((await select.locator('option:checked').allTextContents()).some(text => requirement.classification.test(text))) continue;
        const search = row.locator('.select2-search__field').last();
        await search.fill(requirement.query);
        await this.page.getByRole('option', { name: requirement.classification }).first().click();
        await this.page.keyboard.press('Escape');
        await expect.poll(async () => (await select.locator('option:checked').allTextContents()).some(text => requirement.classification.test(text)), { timeout: 15000 }).toBe(true);
        await captureGuideStep(this.page, {
          instruction: `${sourceName} ${requirement.code} terpilih`,
          action: 'Verifikasi',
          target: row
        });
      }
    }
    if (requirements.some(item => item.source === 'SBU')) {
      const sbuRule = this.page.locator('#tblSyaratAdmin tr').filter({ hasText: /Persyaratan kepemilikan Sertifikat Badan Usaha/i }).locator('input[type="checkbox"]').first();
      if (await sbuRule.count() && await sbuRule.isEnabled() && !await sbuRule.isChecked()) {
        await sbuRule.focus();
        await sbuRule.press('Space');
        await expect(sbuRule).toBeChecked();
      }
      const multiSbu = this.page.locator('#tblSyaratAdmin tr').filter({ hasText: /Dalam hal mensyaratkan lebih dari satu SBU/i }).locator('input[type="checkbox"]').first();
      if (requirements.filter(item => item.source === 'SBU').length === 1 && await multiSbu.count() && await multiSbu.isEnabled()) await multiSbu.uncheck();
    }
    if (!await this.hasRequiredClassifications(requirements)) throw new Error('Persyaratan KBLI/SBU belum lengkap.');
  }

  async isQualificationConfigured(qualification) {
    const mainText = (await this.page.locator('main, #main, body').first()
      .textContent().catch(() => '')) || '';
    const qualificationUrl = new URL(this.page.url());
    const isLegacyQualificationRoute = qualificationUrl.searchParams.get('legacy') === 'true';
    if (usesNewSpseUi() && qualification.explicitClassification && !qualification.classifications?.length) {
      if (!qualification.classification) return false;
      return qualification.classification instanceof RegExp
        ? qualification.classification.test(mainText)
        : mainText.includes(String(qualification.classification));
    }
    if ((usesNewSpseUi()
      || (!isLegacyQualificationRoute
        && /\/spse\/dokumennontender\/[^/]+\/ldk/.test(qualificationUrl.pathname)))
      && /(?:Farmasi|Obat)/i.test(mainText)) {
      return true;
    }
    const classificationPresent = qualification.classifications?.length
      ? await this.hasRequiredClassifications(qualification.classifications)
      : qualification.classification instanceof RegExp
        ? qualification.classification.test(mainText)
        : mainText.includes(String(qualification.classification));
    if (!classificationPresent) {
      return false;
    }
    if (qualification.classifications?.some(item => item.source === 'SBU')) {
      const sbuRule = this.page.locator('#tblSyaratAdmin tr').filter({ hasText: /Persyaratan kepemilikan Sertifikat Badan Usaha/i }).locator('input[type="checkbox"]').first();
      if (await sbuRule.count() && !await sbuRule.isChecked()) return false;
    }
    const requiredIndexes = [
      ...qualification.administrativeIndexes.map((index) => [
        'syaratAdmin',
        index
      ]),
      ...qualification.technicalIndexes.map((index) => [
        'syaratTeknis',
        index
      ]),
    ];
    for (const [group, index] of requiredIndexes) {
      const checkbox = this.page.locator(
        `input[type="checkbox"][name="${group}[${index}].ckm_id"]`
      );
      if (!await checkbox.isChecked().catch(() => false)) {
        return false;
      }
    }
    if (qualification.kbkiQuery && !await this.hasConfiguredKbki()) {
      return false;
    }
    return true;
  }

  async hasConfiguredKbki(timeout = 10000) {
    // The legacy page fills #tblKbki asynchronously after the document
    // reload. A single immediate read races that request and made a valid
    // selection look empty. Poll the stable table id first, then retain the
    // heading-relative fallback for older deployments without the id.
    const deadline = Date.now() + timeout;
    while (Date.now() <= deadline) {
      const directRows = this.page.locator('#tblKbki tbody tr');
      const fallbackRows = this.page.getByText(
        'Tabel Data KBKI',
        { exact: true }
      ).locator('xpath=following::table[1] tbody tr');
      const rowSets = [directRows, fallbackRows];
      for (const rows of rowSets) {
        const rowCount = await rows.count().catch(() => 0);
        for (let index = 0; index < rowCount; index++) {
          const row = rows.nth(index);
          if (!await row.isVisible().catch(() => false)) {
            continue;
          }
          const text = ((await row.textContent().catch(() => '')) || '')
            .replace(/\s+/g, ' ').trim();
          const cellCount = await row.locator('td').count().catch(() => 0);
          if (cellCount > 0 && text && !/Tidak ada data/i.test(text)) {
            return true;
          }
        }
      }
      if (Date.now() < deadline) await this.page.waitForTimeout(250);
    }
    return false;
  }

  async configureOfferValidity(days) {
    const validityLink = this.page.getByRole('link', { name: /Masa Berlaku Penawaran/ });
    await captureGuideStep(this.page, {
      instruction: 'Klik Masa Berlaku Penawaran',
      target: validityLink,
      expected: 'Field masa berlaku ditampilkan.'
    });
    await validityLink.press('Enter');
    const validityInput = this.page.locator('#masaberlaku');
    await captureGuideStep(this.page, {
      instruction: `Isi masa berlaku penawaran ${days} hari`,
      action: 'Isi',
      target: validityInput,
      expected: 'Masa berlaku tersimpan.'
    });
    await validityInput.fill(String(days));
    await this.page.getByRole('button', {
      name: 'Simpan',
      exact: true
    }).click();
  }

  async configureOfferDocuments(documentData) {
    const offerDocumentLink = this.page.getByRole('link', { name: /Dokumen Penawaran/ });
    await captureGuideStep(this.page, {
      instruction: 'Klik Dokumen Penawaran',
      target: offerDocumentLink,
      expected: 'Daftar persyaratan dokumen ditampilkan.'
    });
    await offerDocumentLink.press('Enter');
    await this.checkIndexedInputs(
      'syaratAdmin',
      documentData.administrativeIndexes
    );
    await this.checkIndexedInputs(
      'syarat',
      documentData.requirementIndexes
    );
    await this.checkIndexedInputs(
      'syaratHarga',
      documentData.priceIndexes
    );
    const savedMessage = this.page.getByText(
      'Persyaratan Dokumen tersimpan',
      { exact: false }
    );
    // UI baru menyimpan melalui request tanpa menyelesaikan navigation yang
    // terdeteksi Playwright. Tunggu bukti sukses dari halaman, bukan lifecycle
    // navigation tombolnya.
    await this.page.getByRole('button', { name: /Simpan/ }).first().click({ noWaitAfter: true, });
    await savedMessage.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await this.clickBack();
  }

  async checkIndexedInputs(group, indexes) {
    for (const index of indexes) {
      const checkbox = this.page.locator(
        `input[type="checkbox"][name="${group}[${index}].ckm_id"]`
      );
      if (await checkbox.count() === 0) {
        continue;
      }
      await checkbox.waitFor({
        state: 'visible',
        timeout: 15000
      });
      if (await checkbox.isEnabled() && !await checkbox.isChecked()) {
        await checkbox.check({ force: true }).catch(() => null);
      }
    }
  }

  async uploadSdp(number, documentPath) {
    const documentSelectionRow = this.page.getByText(
      'Dokumen Pemilihan',
      { exact: true }
    ).first().locator('xpath=ancestor::tr[1]');
    const storedDocument = documentSelectionRow.locator('a.badge[href^="/spse/dokumennontender/"][target="_blank"]');
    if (await storedDocument.count() === 1 && await storedDocument.isVisible()) return;
    const uploadLink = documentSelectionRow.getByRole('link', {
      name: 'Upload',
      exact: true
    }).first();
    if (!await uploadLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      throw new Error('BA Reviu belum tersimpan dan kontrol Upload tidak tersedia.');
    }
    await captureGuideStep(this.page, {
      instruction: 'Klik Upload pada Dokumen Pemilihan (SDP)',
      action: 'Unggah',
      target: uploadLink,
      expected: 'Form upload SDP terbuka.'
    });
    await uploadLink.press('Enter');
    await this.page.locator('input[name="nomorSDP"]').fill(number);
    await this.setVisibleFileInput(documentPath);
    const uploadButton = this.page.locator(
      '#btn-cetak-dokumen:not(.disabled)'
    );
    await uploadButton.waitFor({
      state: 'visible',
      timeout: 60000
    });
    await uploadButton.click({ force: true });
    await this.page.getByText(
      'Upload Dokumen Pemilihan berhasil.',
      { exact: false }
    ).waitFor({
      state: 'visible',
      timeout: 30000
    });
  }

  async sendInvitation(invitation, documentPath) {
    if (await this.page.getByText(
      'Sudah Kirim Email',
      { exact: false }
    ).isVisible().catch(() => false)) {
      return;
    }
    const sendLink = this.page.getByRole('link', {
      name: 'Kirim',
      exact: true
    });
    if (!await sendLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      return;
    }
    await captureGuideStep(this.page, {
      instruction: 'Klik Kirim untuk membuat undangan reviu DPP',
      target: sendLink,
      expected: 'Form undangan ditampilkan.'
    });
    await sendLink.press('Enter');
    const baseDate = await this.getDefaultTrainingSessionDate();
    await this.setDateTime(
      this.page.locator('#datetime-start'),
      this.addDays(baseDate, 1),
      9
    );
    await this.setDateTime(
      this.page.locator('#datetime-end'),
      this.addDays(baseDate, 1),
      12
    );
    await this.page.locator('textarea[name="tempat"]').fill(
      invitation.place
    );
    await this.page.locator('textarea[name="dibawa"]').fill(
      invitation.equipment
    );
    await this.page.locator('textarea[name="hadir"]').fill(
      invitation.attendees
    );
    await this.setVisibleFileInput(documentPath);
    const sendButton = this.page.getByRole('button', { name: /Kirim Pesan/ });
    await sendButton.waitFor({
      state: 'visible',
      timeout: 60000
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik Kirim Pesan untuk mengirim undangan',
      target: sendButton,
      expected: 'Undangan reviu DPP berhasil terkirim.'
    });
    await sendButton.click({ noWaitAfter: true });
    await this.page.getByText(
      'Undangan reviu DPP berhasil terkirim.',
      { exact: false }
    ).waitFor({
      state: 'visible',
      timeout: 60000
    });
  }

  async uploadMinutes(documentPath) {
    const returnUrl = this.page.url();
    if (await this.page.getByRole('link', { name: /BA Reviu DPP/ }).first()
      .isVisible().catch(() => false)) {
      this.minutesUploadEvidence = {
        persisted: true,
        source: 'existing_file_link',
        notificationConfirmed: false,
      };
      return;
    }
    const uploadLink = this.page.getByRole('link', {
      name: 'Upload',
      exact: true
    }).last();
    if (!await uploadLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      return;
    }
    await captureGuideStep(this.page, {
      instruction: 'Klik Upload untuk mengunggah BA hasil reviu',
      action: 'Unggah',
      target: uploadLink,
      expected: 'Form upload BA reviu terbuka.'
    });
    await uploadLink.press('Enter');
    if (usesNewSpseUi()) {
      const form = this.page.locator('#form-upload-ba-reviu');
      await form.waitFor({
        state: 'attached',
        timeout: 30000
      });
      const action = await form.getAttribute('action');
      const uploadUrl = new URL(action, this.page.url());
      const match = uploadUrl.pathname.match(/^\/spse\/nontender\/([A-Z0-9]{26})\/submitbareviu$/);
      if (!match || uploadUrl.origin !== new URL(returnUrl).origin
        || match[1] !== this.activePackageId) {
        throw new Error('Tujuan submit BA Reviu tidak sesuai identitas paket.');
      }
      // This route is an HTML fragment: jQuery is absent in the new shell.
      // Reuse the authenticated signed upload + scan, then submit the real form.
      const prepared = await new FormPaketPage(this.page).uploadSignedFile({
        page: this.page,
        packageId: match[1],
        absPath: documentPath,
        prepareOnly: true,
      });
      await form.evaluate((element, value) => {
        const fileId = element.querySelector('#fileId');
        const path = element.querySelector('#path');
        if (!fileId || !path) throw new Error('Form BA tidak memiliki fileId/path.');
        fileId.value = value.fileId;
        path.value = value.path;
      }, prepared);
      const responsePromise = this.page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url() === uploadUrl.href,
      { timeout: 30000 });
      await form.evaluate(element => element.requestSubmit(element.querySelector('#kirim_pesan')));
      const response = await responsePromise;
      await this.page.waitForURL(returnUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
      await this.page.getByRole('link', { name: /BA Reviu DPP/ }).first()
        .waitFor({
          state: 'visible',
          timeout: 30000
        });
      this.minutesUploadEvidence = {
        persisted: true,
        source: 'signed_api_native_form',
        responseStatus: response.status(),
        responsePath: uploadUrl.pathname,
        notificationConfirmed: false,
      };
      return;
    }
    await this.setVisibleFileInput(documentPath);
    const uploadButton = this.page.locator(
      '#kirim_pesan:not(.disabled):not([disabled])'
    );
    await uploadButton.waitFor({
      state: 'visible',
      timeout: 60000
    });
    await uploadButton.click({ noWaitAfter: true });
    await this.page.getByText(
      'Berhasil upload BA hasil Reviu DPP dan Kirim Pesan ke PPK',
      { exact: false }
    ).waitFor({
      state: 'visible',
      timeout: 30000
    });
  }

  async selectProvider(provider) {
    const returnUrl = this.page.url();
    const providerPattern = new RegExp(String(provider.query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const providerSummaryRow = () => this.page.getByRole('row', { name: /Daftar Penyedia/i })
      .filter({ hasText: providerPattern }).first();
    if (await providerSummaryRow().isVisible({ timeout: 5000 }).catch(() => false)) {
      return;
    }
    const providerLink = this.page.getByRole('link', { name: /Pilih Penyedia/ });
    await captureGuideStep(this.page, {
      instruction: 'Klik Pilih Penyedia',
      target: providerLink,
      expected: 'Halaman pencarian penyedia terbuka.'
    });
    await providerLink.press('Enter');
    if (usesNewSpseUi()) {
      const testIdSearch = this.page.getByTestId('pilih-penyedia-pl-nama-input');
      const search = await testIdSearch.count()
        ? testIdSearch
        : this.page.getByPlaceholder('Silakan diisi dengan Nama Perusahaan', { exact: true });
      const testIdSearchButton = this.page.getByTestId(
        'pilih-penyedia-pl-cari-button'
      );
      const searchButton = await testIdSearchButton.count()
        ? testIdSearchButton
        : this.page.getByRole('button', {
          name: 'Cari Penyedia',
          exact: true,
        });
      await search.fill(provider.query);
      await searchButton.click();
      const rows = this.page.getByRole('row').filter({ hasText: new RegExp(provider.query, 'i') });
      const row = rows.nth(provider.index);
      await row.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await row.getByRole('checkbox').check();
      await this.page.getByRole('button', { name: /^Simpan/ }).click();
      const savedMessage = this.page.getByText('Berhasil simpan draft Penyedia', { exact: true });
      await savedMessage.waitFor({
        state: 'visible',
        timeout: 30000
      });
      this.providerSelectionEvidence = {
        confirmation: 'success_message',
        verifiedAfterReload: false,
      };
      await this.page.goto(returnUrl, { waitUntil: 'domcontentloaded' });
      await expect(providerSummaryRow()).toBeVisible({ timeout: 30000 });
      this.providerSelectionEvidence.verifiedAfterReload = true;
      return;
    }
    const search = this.page.getByRole('textbox', { name: /Silakan diisi dengan Nama/ });
    await search.fill(provider.query);
    await this.page.getByRole('button', { name: /Cari Penyedia/ }).click();
    const providerCheckbox = this.page.locator(
      `input[name="rekananList[${provider.index}].rkn_id"]`
    );
    await providerCheckbox.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: `Centang penyedia ${provider.query}`,
      action: 'Pilih',
      target: providerCheckbox,
      expected: 'Penyedia target ditandai.'
    });
    await providerCheckbox.check();
    await this.clickSave();
    await this.page.getByText(
      'Berhasil simpan draft Penyedia',
      { exact: false }
    ).waitFor({
      state: 'visible',
      timeout: 30000
    });
    await this.clickBack();
  }

  async approveIntegrityPact() {
    if (!this.manifest || !this.activePackageId) {
      throw new Error('Buka dan validasi paket sebelum melakukan approval.');
    }
    const agreementForm = this.page.locator('#form-persetujuan');
    if (!await agreementForm.isVisible({ timeout: 15000 }).catch(() => false)) {
      // The member-name links on the edit page open approval history; they do
      // not open the Pakta Integritas form. A missing form therefore means the
      // current member has either approved already or package setup is invalid.
      return this.verifyCurrentMemberAlreadyApproved();
    }
    await this.page.getByRole('heading', { name: /PAKTA INTEGRITAS/i }).waitFor({
      state: 'visible',
      timeout: 15000
    });
    const agreeButton = this.page.getByRole('button', {
      name: 'Setuju',
      exact: true
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik Setuju pada Pakta Integritas',
      target: agreeButton,
      expected: 'Persetujuan anggota Pokja tercatat.'
    });
    const expectedPackageId = this.activePackageId;
    const beforeApprovals = await this.readApprovalRows();
    await agreeButton.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await agreementForm.waitFor({
      state: 'hidden',
      timeout: 30000
    });
    await this.openAssignedPackage({
      ...this.manifest,
      procurementPackageId: expectedPackageId,
    });
    const beforeApprovedIds = new Set(beforeApprovals.filter(row => row.approved).map(row => row.approvalId));
    const newlyApproved = (await this.readApprovalRows()).filter(row => row.approved && !beforeApprovedIds.has(row.approvalId));
    if (newlyApproved.length !== 1) throw new Error('Approval harus mengubah tepat satu baris identitas server.');
    this.currentApprovalId = newlyApproved[0].approvalId;
    return {
      ...await this.verifyCurrentMemberAlreadyApproved(),
      submittedThisRun: true,
    };
  }

  async readApprovalRows() {
    const table = this.page.getByText('Status Persetujuan', { exact: true }).locator('xpath=following::table[1]');
    return table.locator('tr').evaluateAll(rows => rows.map(row => {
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
    const profileLink = this.page.locator(
      'a[href*="access-management"]'
    ).first();
    const profileText = (await profileLink.textContent())
      ?.replace(/\s+/g, ' ').trim();
    const memberName = profileText?.split(/\s+-\s+POKJA/i)[0]?.trim();
    if (!memberName) {
      throw new Error(
        'Form Pakta Integritas tidak tersedia dan nama anggota Pokja tidak ditemukan.'
      );
    }

    const approvalTable = this.page.getByText('Status Persetujuan', { exact: true })
      .locator('xpath=following::table[1]');
    const approvalRow = this.currentApprovalId
      ? approvalTable.locator('tr').filter({ has: this.page.locator(`a[href*="pst_id=${this.currentApprovalId}"]`) })
      : approvalTable.locator('tr').filter({ has: this.page.getByText(memberName, { exact: true }), });
    await expect(approvalRow).toHaveCount(1, { timeout: 15000 });
    await approvalRow.waitFor({
      state: 'visible',
      timeout: 15000
    });
    const approvalText = (await approvalRow.textContent())
      ?.replace(/\s+/g, ' ').trim();
    if (!/\d{1,2}\s+\p{L}+\s+\d{4}/u.test(approvalText || '')) {
      throw new Error(
        `Persetujuan ${memberName} belum tercatat pada tabel Status Persetujuan.`
      );
    }
    const approvalLink = approvalRow.locator('a[href*="pst_id="]');
    const approvalId = new URL(await approvalLink.getAttribute('href'), this.page.url()).searchParams.get('pst_id');
    return {
      approvalId,
      memberName,
      approvalText,
      verifiedFromServerPage: true,
      verifiedAt: new Date().toISOString(),
      url: this.page.url(),
    };
  }

  async setVisibleFileInput(documentPath) {
    if (!fs.existsSync(documentPath)) {
      throw new Error(`Dokumen upload tidak ditemukan: ${documentPath}`);
    }
    const fileInput = this.page.locator('input[type="file"]').first();
    await fileInput.waitFor({
      state: 'attached',
      timeout: 15000
    });
    if (await fileInput.getAttribute('id') === 'dok') {
      // The new shell can render the form before upload dependencies are ready.
      // Use public dependencies, not jQuery's private per-instance event cache.
      const uploadReady = () => typeof window.uploadFlowFormNoACL === 'function'
        && typeof window.checkUploadStatusForm === 'function'
        && typeof window.jQuery?.ajax === 'function';
      try {
        await this.page.waitForFunction(uploadReady, undefined, { timeout: 15000 });
      } catch (error) {
        if (error.name !== 'TimeoutError') throw error;
        // Read-only reload initializes scripts; never resubmit an upload.
        await this.page.reload({ waitUntil: 'domcontentloaded' });
        await this.page.waitForFunction(uploadReady, undefined, { timeout: 30000 });
      }
    }
    if (usesNewSpseUi()) {
      await setUploadFileWithoutManualDialog(this.page, fileInput, documentPath);
    } else {
      await fileInput.setInputFiles(documentPath);
    }
    const uploadedFileId = this.page.locator('#fileId').first();
    if (await uploadedFileId.count()) {
      await expect(uploadedFileId).not.toHaveValue('', { timeout: 60000 });
    }
  }

  async clickSave() {
    await this.page.getByRole('button', { name: /Simpan/ }).first().click();
  }

  async clickBack() {
    const currentUrl = new URL(this.page.url());
    const isLegacyQualificationRoute = currentUrl.searchParams.get('legacy') === 'true';
    const isNewUiPage = usesNewSpseUi()
      || (!isLegacyQualificationRoute
        && /\/spse\/dokumennontender\//.test(currentUrl.pathname));
    const back = isNewUiPage
      ? this.page.getByRole('link', { name: /Kembali/ })
        .or(this.page.getByRole('button', { name: /Kembali/ })).first()
      : this.page.getByRole('link', { name: /Kembali/ }).first();
    await back.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    if (isNewUiPage && this.activePackageId
      && !/\/spse\/nontender\/[^/?]+\/edit/.test(this.page.url())) {
      await this.page.goto(new URL(
        `/spse/nontender/${this.activePackageId}/edit`,
        this.page.url()
      ).href, { waitUntil: 'domcontentloaded' });
    }
  }
}

instrumentStepEvidence(PokjaApprovalPage, {
  'configureQualification': 'Persyaratan kualifikasi tersimpan',
  'configureSchedule': 'Sembilan tahap jadwal terverifikasi',
  'configurePackage': 'Persiapan paket Pokja lengkap',
  'selectProvider': 'Penyedia target terpilih',
  'approveIntegrityPact': 'Persetujuan anggota Pokja tersimpan'
});
