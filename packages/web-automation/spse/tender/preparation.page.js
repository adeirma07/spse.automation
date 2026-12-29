import fs from 'node:fs';
import { expect } from '@playwright/test';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { FormPaketPage } from '../pom/paket/form-paket.page.js';
import {
  configureTenderBasics,
  configureTenderOfferChecklist,
} from './preparation-basics.page.js';

const DATE_TIME = /^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}$/;

function normalized(value) {
  return String(value ?? '').trim();
}

function validateRange(range, index) {
  const start = normalized(range?.start);
  const end = normalized(range?.end);
  if (!DATE_TIME.test(start) || !DATE_TIME.test(end)) {
    throw new Error(`Jadwal Tender baris ${index + 1} harus DD-MM-YYYY HH:mm.`);
  }
  return {
    start,
    end
  };
}

function parseDateTime(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/.exec(value);
  if (!match) return new Date(Number.NaN);
  const date = new Date(
    Number(match[3]),
    Number(match[2]) - 1,
    Number(match[1]),
    Number(match[4]),
    Number(match[5])
  );
  return date.getFullYear() === Number(match[3])
    && date.getMonth() === Number(match[2]) - 1
    && date.getDate() === Number(match[1])
    && date.getHours() === Number(match[4])
    && date.getMinutes() === Number(match[5])
    ? date
    : new Date(Number.NaN);
}

export function validateTenderScheduleRanges(ranges) {
  if (!Array.isArray(ranges) || ![12, 13, 20, 21, 22].includes(ranges.length)) {
    throw new Error('Jadwal Tender wajib memiliki tepat 12, 13, 20, 21, atau 22 baris.');
  }
  const normalizedRanges = ranges.map(validateRange).map((range, index) => {
    const start = parseDateTime(range.start);
    const end = parseDateTime(range.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new Error(`Jadwal Tender baris ${index + 1} memiliki tanggal tidak valid.`);
    }
    if (start >= end) {
      throw new Error(`Jadwal Tender baris ${index + 1} harus mulai sebelum selesai.`);
    }
    return {
      ...range,
      startDate: start,
      endDate: end
    };
  });
  for (let index = 1; index < normalizedRanges.length; index += 1) {
    if (normalizedRanges[index].startDate < normalizedRanges[index - 1].startDate) {
      throw new Error(`Urutan tanggal jadwal Tender berubah pada baris ${index + 1}.`);
    }
  }
  // SPSE requires announcement, determination/announcement, and objection
  // windows to follow their predecessor stages; overlapping later stages are
  // left to the server's method-specific rules.
  if (ranges.length === 12 || ranges.length === 13) {
    const winnerDecisionIndex = ranges.length === 13 ? 8 : 7;
    if (normalizedRanges[2].startDate < normalizedRanges[0].startDate) {
      throw new Error('Pemberian Penjelasan tidak boleh mendahului pengumuman Tender.');
    }
    if (normalizedRanges[winnerDecisionIndex + 1].startDate <= normalizedRanges[winnerDecisionIndex].endDate) {
      throw new Error('Pengumuman Pemenang harus setelah Penetapan Pemenang selesai.');
    }
    if (normalizedRanges[winnerDecisionIndex + 2].startDate <= normalizedRanges[winnerDecisionIndex + 1].endDate) {
      throw new Error('Masa Sanggah harus dimulai setelah Pengumuman Pemenang.');
    }
  } else if (ranges.length === 20 || ranges.length === 21 || ranges.length === 22) {
    if (normalizedRanges[2].startDate < normalizedRanges[0].startDate) {
      throw new Error('Penjelasan Dokumen Prakualifikasi tidak boleh mendahului pengumuman.');
    }
    if (normalizedRanges[7].startDate <= normalizedRanges[6].endDate) {
      throw new Error('Pengumuman Hasil Prakualifikasi harus setelah Penetapan Hasil Kualifikasi selesai.');
    }
    if (normalizedRanges[8].startDate <= normalizedRanges[7].endDate) {
      throw new Error('Masa Sanggah Prakualifikasi harus dimulai setelah Pengumuman Hasil Prakualifikasi.');
    }
    const winnerDecisionIndex = ranges.length === 22 ? 17 : 15;
    if (normalizedRanges[winnerDecisionIndex + 1].startDate <= normalizedRanges[winnerDecisionIndex].endDate) {
      throw new Error('Pengumuman Pemenang harus setelah Penetapan Pemenang selesai.');
    }
    if (normalizedRanges[winnerDecisionIndex + 2].startDate <= normalizedRanges[winnerDecisionIndex + 1].endDate) {
      throw new Error('Masa Sanggah harus dimulai setelah Pengumuman Pemenang.');
    }
  }
  return normalizedRanges.map(range => ({
    start: range.start,
    end: range.end,
  }));
}

/**
 * Validasi fixture dilakukan sebelum browser melakukan mutasi apa pun.
 * Dengan begitu data yang belum lengkap tidak meninggalkan checkpoint inFlight.
 */
export function missingTenderPreparationInputs(preparation, reviewMinutes) {
  const missing = [];
  const rangeCount = preparation?.schedule?.ranges?.length;
  if (!Array.isArray(preparation?.schedule?.ranges)
    || ![12, 13, 20, 21, 22].includes(rangeCount)) {
    missing.push('preparation.schedule.ranges (12, 13, 20, 21, atau 22 baris)');
  } else {
    try {
      validateTenderScheduleRanges(preparation.schedule.ranges);
    } catch (error) {
      missing.push(error.message);
    }
  }
  const qualification = preparation?.qualification;
  if (!qualification || !normalized(qualification.source)
    || !normalized(qualification.query)
    || !normalized(qualification.classification)) {
    missing.push('preparation.qualification (source, query, classification)');
  }
  if (!reviewMinutes || !fs.existsSync(reviewMinutes)) {
    missing.push('documents.reviewMinutes atau SPSE_TENDER_REVIEW_MINUTES_DOCUMENT');
  }
  const invitation = preparation?.reviewInvitation;
  if (!invitation || !DATE_TIME.test(normalized(invitation.start))
    || !DATE_TIME.test(normalized(invitation.end))
    || !normalized(invitation.place)
    || !normalized(invitation.mechanism)
    || !normalized(invitation.link)) {
    missing.push('preparation.reviewInvitation (start, end, place, mechanism, link)');
  }
  return missing;
}

function setDateTimeValue(locator, value) {
  return locator.evaluate((element, nextValue) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    );
    if (descriptor?.set) descriptor.set.call(element, nextValue);
    else element.value = nextValue;
    for (const type of ['input', 'change', 'blur']) {
      element.dispatchEvent(new Event(type, { bubbles: true }));
    }
  }, value);
}

export class TenderPreparationPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async open() {
    const url = new URL(`/spse/lelang/${this.state.tenderId}/edit`, this.state.baseUrl).href;
    const response = await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    if (!response?.ok()) throw new Error(`Form preparation Tender HTTP ${response?.status()}.`);
    await expect(this.page.locator('body')).toContainText(this.state.packageName);
    await expect(this.page.locator('body')).toContainText(this.state.tenderId);
    await expect(this.page.locator('a[href*="access-management"]')).toContainText(/POKJA/i);
  }

  async verifyPreparationDocuments() {
    for (const label of [/Kerangka Acuan/, /Rancangan Kontrak/, /Uraian Singkat/]) {
      const link = this.page.getByRole('link', { name: label }).first();
      await expect(link).toBeVisible();
      const href = await link.getAttribute('href');
      if (!href) throw new Error(`Tautan dokumen ${label} tidak memiliki URL.`);
      const response = await this.page.request.get(new URL(href, this.page.url()).href);
      const body = await response.text();
      if (!response.ok() || !/\/dl\//.test(body)) {
        throw new Error(`Dokumen persiapan belum tersedia: ${label}.`);
      }
    }
  }

  async configureSchedule(schedule, beforeMutation) {
    const url = new URL(`/spse/jadwal/${this.state.tenderId}/list`, this.page.url()).href;
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText(this.state.packageName);
    const ranges = validateTenderScheduleRanges(schedule.ranges);
    const actual = await Promise.all(ranges.map(async (_, index) => ({
      start: await this.page.locator(`#mulai${index}`).inputValue(),
      end: await this.page.locator(`#akhir${index}`).inputValue(),
    })));
    const same = actual.every((range, index) => (
      range.start === ranges[index].start && range.end === ranges[index].end
    ));
    const needsSessionAlignment = Boolean(
      schedule.trainingSessionId && !this.state.preparationScheduleSession
    );
    let sessionEvidence;
    if (!same || needsSessionAlignment) {
      await beforeMutation();
      if (needsSessionAlignment) {
        const leadMinutes = Number.isInteger(schedule.sessionLeadMinutes)
          ? schedule.sessionLeadMinutes
          : 5;
        if (leadMinutes < 1) throw new Error('sessionLeadMinutes harus positif.');
        const first = this.parseDateTime(ranges[0].start);
        first.setMinutes(first.getMinutes() - leadMinutes);
        const sessionTime = this.formatDateTime(first);
        await new TrainingSessionPage(this.page).activateNamedAndSetTime(
          schedule.trainingSessionId,
          sessionTime,
          this.page.url()
        );
        sessionEvidence = {
          sessionId: schedule.trainingSessionId,
          sessionTime,
          leadMinutes,
          alignedTo: ranges[0].start,
          verifiedAfterReload: true,
        };
      }
      for (let index = 0; index < ranges.length; index += 1) {
        await setDateTimeValue(this.page.locator(`#mulai${index}`), ranges[index].start);
        await setDateTimeValue(this.page.locator(`#akhir${index}`), ranges[index].end);
      }
      const saved = this.page.waitForResponse(response => (
        response.request().method() === 'POST'
        && new URL(response.url()).pathname === `/spse/jadwal/${this.state.tenderId}/simpan`
      ), { timeout: 30000 });
      await this.page.locator('#simpan').click();
      const response = await saved;
      if (response.status() >= 400) throw new Error(`Jadwal Tender ditolak HTTP ${response.status()}.`);
    }
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    const persisted = await Promise.all(ranges.map(async (_, index) => ({
      start: await this.page.locator(`#mulai${index}`).inputValue(),
      end: await this.page.locator(`#akhir${index}`).inputValue(),
    })));
    if (JSON.stringify(persisted) !== JSON.stringify(ranges)) {
      throw new Error('Jadwal Tender belum sama setelah reload server.');
    }
    return {
      ranges,
      ...(sessionEvidence ? { session: sessionEvidence } : {}),
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString()
    };
  }

  parseDateTime(value) {
    const match = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/.exec(value);
    if (!match) throw new Error(`Tanggal jadwal tidak valid: ${value}.`);
    return new Date(
      Number(match[3]),
      Number(match[2]) - 1,
      Number(match[1]),
      Number(match[4]),
      Number(match[5])
    );
  }

  formatDateTime(value) {
    const pad = number => String(number).padStart(2, '0');
    return `${pad(value.getDate())}-${pad(value.getMonth() + 1)}-${value.getFullYear()} `
      + `${pad(value.getHours())}:${pad(value.getMinutes())}`;
  }

  async configureQualification(qualification, beforeMutation) {
    await this.open();
    const ldkLink = this.page.getByRole('link', { name: /Persyaratan Kualifikasi/ }).first();
    await expect(ldkLink).toBeVisible();
    const url = new URL(await ldkLink.getAttribute('href'), this.page.url()).href;
    const navigation = this.page.waitForNavigation({
      waitUntil: 'domcontentloaded',
      timeout: 30000
    })
      .catch(() => null);
    await ldkLink.click();
    const ldkResponse = await navigation;
    if (ldkResponse && ldkResponse.status() >= 500) {
      throw new Error(`Form Persyaratan Kualifikasi sementara tidak tersedia (HTTP ${ldkResponse.status()}).`);
    }
    const bodyText = await this.page.locator('body').innerText().catch(() => '');
    if (/Kami Sedang Istirahat Sebentar|Layanan kami saat ini tidak dapat diakses/i.test(bodyText)) {
      throw new Error('Form Persyaratan Kualifikasi sedang dalam pemeliharaan; tahap dihentikan sebelum mutasi.');
    }
    if (await this.page.locator('#sumber_kualifikasi_0').count() === 0) {
      return this.configureNewUiQualification(qualification, beforeMutation);
    }
    const source = this.page.locator('#sumber_kualifikasi_0');
    await expect(source).toBeVisible();
    const sourceValue = normalized(qualification.source).toLowerCase();
    const currentSource = await source.inputValue();
    const sourceMatches = value => value === sourceValue || value.startsWith(`${sourceValue}2020`);
    const row = source.locator('xpath=ancestor::tr[1]');
    const configuredOnPage = async () => {
      const actualSource = await source.inputValue();
      const selectedOptions = await this.page.locator('#klasifikasi_0 option:checked').allTextContents();
      const selectedLabels = await row.locator('.select2-selection__choice').allTextContents();
      const renderedSelection = await row.locator('.klasifikasi-select')
        .locator('xpath=following-sibling::span')
        .locator('.select2-selection').textContent().catch(() => '');
      const rowText = await row.innerText();
      const classificationIds = JSON.parse(await this.page.locator('#klasifikasi_id_hidden_0').inputValue().catch(() => '[]'));
      const classificationMetadata = JSON.parse(await this.page.locator('#klasifikasi_code_metadata_hidden_0').inputValue().catch(() => '[]'));
      const selectedRequirements = await Promise.all([
        ...(qualification.administrativeIndexes || []).map(index => this.page.locator(`input[name="syaratAdmin[${index}].ckm_id"]`).isChecked()),
        ...(qualification.technicalIndexes || []).map(index => this.page.locator(`input[name="syaratTeknis[${index}].ckm_id"]`).isChecked()),
      ]);
      return sourceMatches(actualSource)
        && ([...selectedOptions, ...selectedLabels, renderedSelection, rowText]
          .some(text => text.includes(qualification.classification)))
        && classificationIds.length > 0
        && classificationMetadata.some(item => item.code === qualification.classification)
        && selectedRequirements.every(Boolean);
    };
    let configured = sourceMatches(currentSource) && await configuredOnPage();
    if (configured) {
      await this.page.reload({ waitUntil: 'domcontentloaded' });
      await expect.poll(configuredOnPage, { timeout: 20000 }).toBe(true);
    }
    if (!configured) {
      if (await source.isDisabled()) {
        throw new Error('Persyaratan kualifikasi terkunci oleh server dan klasifikasi belum dapat diverifikasi; tidak ada perubahan yang dikirim.');
      }
      await beforeMutation();
      if (!sourceMatches(currentSource)) await source.selectOption(sourceValue);
      await row.locator('.klasifikasi-select')
        .locator('xpath=following-sibling::span')
        .locator('.select2-selection').click();
      const search = row.locator('.select2-search__field').last();
      await expect(search).toBeVisible({ timeout: 15000 });
      await search.fill(qualification.query);
      const visibleOption = this.page.locator('.select2-results__option:visible').last();
      await expect(visibleOption).toContainText(qualification.classification, { timeout: 30000 });
      await search.press('ArrowDown');
      await search.press('Enter');
      await expect(row.locator('.select2-selection__choice').last())
        .toContainText(qualification.classification, { timeout: 15000 });
      await this.page.keyboard.press('Escape');
      for (const index of [...(qualification.administrativeIndexes || [])]) {
        const checkbox = this.page.locator(`input[name="syaratAdmin[${index}].ckm_id"]`);
        if (await checkbox.count()) await checkbox.check({ force: true });
      }
      for (const index of [...(qualification.technicalIndexes || [])]) {
        const checkbox = this.page.locator(`input[name="syaratTeknis[${index}].ckm_id"]`);
        if (await checkbox.count()) await checkbox.check({ force: true });
      }
      const form = this.page.locator('#form-dok-lelang');
      const formAction = new URL(await form.getAttribute('action'), this.page.url());
      if (!/\/spse\/dokumen\/[^/]+\/ldksubmitbaru$/.test(formAction.pathname)
        || (await form.getAttribute('method')).toLowerCase() !== 'post') {
        throw new Error(`Target form Persyaratan Kualifikasi tidak sesuai: ${formAction.pathname}.`);
      }
      const saved = this.page.waitForResponse(response => (
        response.request().method() === 'POST'
        && new URL(response.url()).pathname === formAction.pathname
      ), { timeout: 30000 });
      await form.evaluate(element => {
        const submitter = element.querySelector('button#simpan, button[name="simpan"]');
        if (!submitter) throw new Error('Tombol Simpan pada form kualifikasi tidak ditemukan.');
        element.requestSubmit(submitter);
      });
      const saveResponse = await saved;
      if (saveResponse.status() >= 400) throw new Error(`Persyaratan kualifikasi ditolak HTTP ${saveResponse.status()}.`);
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      if (!this.page.url().includes(new URL(url).pathname)) {
        await this.page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => null);
      }
      await expect.poll(configuredOnPage, { timeout: 20000 }).toBe(true);
      configured = true;
    }
    if (!configured) throw new Error('Persyaratan kualifikasi belum terverifikasi setelah reload.');
    return {
      source: sourceValue,
      classification: qualification.classification,
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString(),
    };
  }

  async configureNewUiQualification(qualification, beforeMutation) {
    const selectedLabelSelector = [
      '.select__single-value',
      '.select__multi-value__label',
      '[class*="singleValue"]',
      '[class*="multiValue"] > div:first-child',
    ].join(', ');
    const freeTextClassification = this.page.locator('input[placeholder*="bidang usaha" i]').first();
    const hasSelectedClassification = async () => {
      if (await freeTextClassification.isVisible().catch(() => false)) {
        const textValue = (await freeTextClassification.inputValue().catch(() => '')).trim();
        if (textValue.includes(qualification.classification)) return true;
      }
      const labels = (
        await this.page.locator(selectedLabelSelector).allTextContents()
      ).map(value => value.replace(/\s+/g, ' ').trim());
      if (labels.some(value => value.includes(qualification.classification))) return true;
      const pageText = await this.page.locator('main, form, body').first().innerText().catch(() => '');
      return /KLASIFIKASI|KBLI\s+202\d\s+terpilih/i.test(pageText)
        && pageText.includes(qualification.classification);
    };

    await this.page.locator('[aria-label^="Sumber klasifikasi"], :text("Sumber Klasifikasi")').first()
      .waitFor({
        state: 'visible',
        timeout: 30000
      });

    if (!await hasSelectedClassification()) {
      const sourcePattern = new RegExp(`^${qualification.source}(?:\\s+\\d{4})?$`, 'i');
      const sourceTrigger = this.page.locator([
        '.select__placeholder',
        '.select__single-value',
        '[class*="singleValue"]',
      ].join(', ')).filter({ hasText: /Pilih sumber\.\.\.|KBLI|SBU|Lainnya/i }).first();
      if (await sourceTrigger.waitFor({
        state: 'visible',
        timeout: 5000
      }).then(() => true).catch(() => false)) {
        const currentSource = (await sourceTrigger.textContent().catch(() => '')).trim();
        if (!sourcePattern.test(currentSource)) {
          await beforeMutation();
          await sourceTrigger.click();
          const sourceOption = this.page.locator('[role="option"], .select__option')
            .filter({ hasText: sourcePattern }).first();
          if (await sourceOption.waitFor({
            state: 'visible',
            timeout: 5000
          }).then(() => true).catch(() => false)) {
            await sourceOption.click();
          } else {
            await this.page.getByText(sourcePattern, { exact: true }).last().click();
          }
        }
      }

      if (/^lainnya$/i.test(qualification.source)) {
        await expect(freeTextClassification).toBeVisible({ timeout: 15000 });
        await beforeMutation();
        await freeTextClassification.fill(qualification.query || qualification.classification);
      } else {
        const classification = this.page.locator(
          'input[role="combobox"]:not([disabled]):not(#react-select-footer-timezone-input):not([aria-readonly="true"])'
        ).last();
        await expect(classification).toBeVisible({ timeout: 30000 });
        const clear = this.page.locator('.select__clear-indicator, [class*="clearIndicator"]').last();
        if (await clear.isVisible().catch(() => false)) {
          await beforeMutation();
          await clear.click();
        }
        await beforeMutation();
        await classification.scrollIntoViewIfNeeded();
        await classification.click({ force: true });
        await classification.fill(qualification.query);
        const option = this.page.locator('[role="option"], .select__option')
          .filter({ hasText: qualification.classification }).first();
        await expect(option).toBeVisible({ timeout: 30000 });
        await option.click({ force: true });
      }
    }

    await expect.poll(hasSelectedClassification, { timeout: 15000 }).toBe(true);

    const chooseKbkiBtn = this.page.getByRole('button', {
      name: 'Pilih KBKI',
      exact: true
    });
    if (await chooseKbkiBtn.isVisible().catch(() => false)
      && await this.page.getByText('Belum ada KBKI dipilih', { exact: false }).isVisible().catch(() => false)) {
      await beforeMutation();
      await chooseKbkiBtn.click();
      const kbkiDialog = this.page.getByRole('dialog');
      await kbkiDialog.waitFor({
        state: 'visible',
        timeout: 15000
      });
      const searchInput = kbkiDialog.getByRole('searchbox', { name: 'Cari KBKI' })
        .or(kbkiDialog.locator('input[type="search"]')).first();
      await searchInput.fill(qualification.kbkiQuery || 'pipa');
      const kbkiCheckbox = qualification.kbkiCode
        ? kbkiDialog.locator(`input[type="checkbox"][aria-label="KBKI ${qualification.kbkiCode}"]`).first()
        : kbkiDialog.locator('tbody input[type="checkbox"]').first();
      await kbkiCheckbox.waitFor({
        state: 'visible',
        timeout: 15000
      });
      await kbkiCheckbox.check({ force: true });
      await kbkiDialog.getByRole('button', {
        name: 'Simpan',
        exact: true
      }).click();
      await kbkiDialog.waitFor({
        state: 'hidden',
        timeout: 15000
      });
      await expect(this.page.getByText('Belum ada KBKI dipilih', { exact: false }))
        .toBeHidden({ timeout: 15000 }).catch(() => null);
    }
    const kbkiSatisfied = async () => {
      if (!await chooseKbkiBtn.isVisible().catch(() => false)) {
        return true;
      }
      return !await this.page.getByText('Belum ada KBKI dipilih', { exact: false }).isVisible().catch(() => false);
    };
    const retryPadanan = this.page.getByRole('button', { name: /Coba lagi/i }).first();
    if (await this.page.getByText(/Gagal memuat padanan/i).first().isVisible().catch(() => false)
      && await retryPadanan.isVisible().catch(() => false)) {
      await retryPadanan.click().catch(() => null);
    }
    const save = this.page.getByRole('button', {
      name: 'Simpan',
      exact: true
    });
    await expect(save).toBeVisible();
    const mutationPromise = this.page.waitForResponse(res => (
      res.request().method() === 'POST'
      && (res.request().postData() || '').includes('procurementUpsertQualificationRequirements')
    ), { timeout: 15000 }).catch(() => null);
    await beforeMutation();
    await save.click();
    const mutationResponse = await mutationPromise;
    if (!mutationResponse) {
      const validationBanner = await this.page.getByText(/Periksa kembali isian Anda/i).first()
        .isVisible({ timeout: 2000 }).catch(() => false);
      if (validationBanner) {
        throw new Error('Simpan Persyaratan Kualifikasi ditolak validasi form SPSE (Periksa kembali isian Anda).');
      }
    } else if (mutationResponse.status() >= 400) {
      throw new Error(`Simpan Persyaratan Kualifikasi gagal HTTP ${mutationResponse.status()}.`);
    }
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.locator('[aria-label^="Sumber klasifikasi"], :text("Sumber Klasifikasi")').first()
      .waitFor({
        state: 'visible',
        timeout: 30000
      });
    await expect.poll(hasSelectedClassification, { timeout: 20000 }).toBe(true);
    await expect.poll(kbkiSatisfied, { timeout: 20000 }).toBe(true);
    return {
      source: qualification.source,
      classification: qualification.classification,
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString(),
    };
  }

  async configureReview(invitation, reviewMinutes, beforeMutation) {
    await this.open();
    const rowFor = label => this.page.getByText(label, { exact: true }).first()
      .locator('xpath=ancestor::*[self::tr or contains(@class, "card") or contains(@class, "row")][1]');
    const invitationRow = rowFor('Undangan Reviu Dokumen Persiapan Pemilihan');
    const reviewRow = rowFor('Berita Acara Hasil Reviu');
    const reviewStatus = await reviewRow.innerText();
    const reviewLink = reviewRow.locator('a[href*="/spse/dl/"], a[href*="/spse/download/ba-reviu-dpp"]');
    if (await reviewLink.count() > 0 && await reviewLink.first().isVisible()
      && !/Tidak ada BA Hasil Reviu/i.test(reviewStatus)) {
      return {
        existing: true,
        verifiedAfterReload: true,
        verifiedAt: new Date().toISOString()
      };
    }
    const invitationStatus = await invitationRow.innerText().catch(() => '');
    const invitationAlreadySent = /Sudah Kirim Email|Sudah kirim undangan|Email terkirim/i.test(invitationStatus);
    if (!invitationAlreadySent) {
      const send = invitationRow.getByRole('link', {
        name: 'Kirim',
        exact: true
      }).first();
      if (await send.isVisible().catch(() => false)) {
        await send.click();
      } else {
        const sendUrl = new URL(`/spse/lelang/${this.state.tenderId}/kirimpesan`, this.state.baseUrl);
        const response = await this.page.goto(sendUrl.href, { waitUntil: 'domcontentloaded' });
        if (!response?.ok()) {
          throw new Error(`Form undangan reviu tidak tersedia (HTTP ${response?.status() ?? 'tanpa respons'}).`);
        }
      }
      await expect(this.page.locator('#datetime-start')).toBeVisible({ timeout: 15000 });
      for (const [selector, value] of [
        ['textarea[name="tempat"]', invitation.place],
        ['textarea[name="dibawa"]', invitation.bring || 'Dokumen persiapan pemilihan.'],
        ['textarea[name="hadir"]', invitation.attendees || 'Anggota Pokja dan PPK.'],
      ]) {
        const field = this.page.locator(selector).first();
        if (await field.count()) await field.fill(value);
      }
      let startStr = invitation.start;
      let endStr = invitation.end;
      const footerClockPattern = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s+(\d{2}):(\d{2})\s+WIB/i;
      await expect(this.page.locator('body')).toContainText(footerClockPattern, { timeout: 10000 }).catch(() => null);
      const footerText = await this.page.locator('body').innerText().catch(() => '');
      const footerMatch = footerClockPattern.exec(footerText);
      const months = {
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
        desember: 11
      };
      let serverNow = new Date();
      if (footerMatch && months[footerMatch[2].toLowerCase()] != null) {
        serverNow = new Date(
          Number(footerMatch[3]),
          months[footerMatch[2].toLowerCase()],
          Number(footerMatch[1]),
          Number(footerMatch[4]),
          Number(footerMatch[5])
        );
      }
      {
        let startTime = this.parseDateTime(invitation.start);
        const sessionStart = this.state.preparationScheduleSession?.sessionTime
          ? this.parseDateTime(this.state.preparationScheduleSession.sessionTime).getTime()
          : 0;
        // The invitation service validates real time even inside a training
        // class whose clock may intentionally be set in the past.
        const earliestStart = Math.max(serverNow.getTime(), sessionStart, Date.now()) + 20 * 60 * 1000;
        if (startTime.getTime() < earliestStart) {
          startTime = new Date(earliestStart);
          const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);
          startStr = this.formatDateTime(startTime);
          endStr = this.formatDateTime(endTime);
        }
      }
      await setDateTimeValue(this.page.locator('#datetime-start'), startStr);
      await setDateTimeValue(this.page.locator('#datetime-end'), endStr);
      const mechanismOption = this.page.locator('option')
        .filter({ hasText: new RegExp(`^${invitation.mechanism}$`) }).last();
      await mechanismOption.locator('xpath=..').selectOption({ label: invitation.mechanism });
      const invitationLink = this.page.locator(
        'input[type="url"], input[name*="link" i], input[id*="link" i], textarea[name*="link" i]'
      ).first();
      if (invitation.mechanism === 'Online' && !await invitationLink.isVisible()) {
        // A saved Online default can leave its dependent field collapsed.
        // Use the actual select change handlers to restore the correct UI.
        const mechanismSelect = mechanismOption.locator('xpath=..');
        await expect.poll(async () => {
          await mechanismSelect.selectOption({ label: 'Offline' });
          await mechanismSelect.selectOption({ label: 'Online' });
          return invitationLink.isVisible();
        }, {
          timeout: 15000,
          intervals: [500, 1000]
        }).toBe(true);
      }
      await expect(invitationLink).toBeVisible({ timeout: 10000 });
      await invitationLink.fill(invitation.link);
      await this.page.locator('input[type="file"]').first().setInputFiles(reviewMinutes);
      for (const selector of ['#datetime-start', '#datetime-end', 'textarea[name="tempat"]',
        'textarea[name="dibawa"]', 'textarea[name="hadir"]']) {
        const field = this.page.locator(selector);
        await field.dispatchEvent('input');
        await field.dispatchEvent('change');
        await field.dispatchEvent('blur');
      }
      const sendButton = this.page.getByRole('button', { name: /Kirim Pesan/i });
      await expect(sendButton).toBeEnabled({ timeout: 60000 });
      const submitPath = `/spse/lelang/${this.state.tenderId}/submitkirimpesan`;
      const submitted = this.page.waitForResponse(response => (
        response.request().method() === 'POST'
        && new URL(response.url()).pathname === submitPath
      ), { timeout: 60000 });
      await beforeMutation();
      await sendButton.click({ noWaitAfter: true });
      const response = await submitted;
      if (response.status() >= 400) throw new Error(`Undangan reviu ditolak HTTP ${response.status()}.`);
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      await expect(this.page.locator('body')).toContainText(/Undangan reviu DPP berhasil terkirim/i, { timeout: 30000 });
      await this.open();
    }
    const refreshedInvitationRow = rowFor('Undangan Reviu Dokumen Persiapan Pemilihan');
    await expect(refreshedInvitationRow).toContainText(/Sudah Kirim Email|Sudah kirim undangan|Email terkirim/i);
    const editUrl = new URL(`/spse/lelang/${this.state.tenderId}/edit`, this.state.baseUrl).href;
    const formUrl = new URL(`/spse/lelang/${this.state.tenderId}/uploadbareviu`, this.state.baseUrl);
    const formResponse = await this.page.goto(formUrl.href, { waitUntil: 'domcontentloaded' });
    if (!formResponse?.ok()) {
      throw new Error(`Form BA Reviu tidak tersedia (HTTP ${formResponse?.status() ?? 'tanpa respons'}).`);
    }
    const form = this.page.locator('#form-upload-ba-reviu');
    await expect(form).toBeAttached({ timeout: 15000 });
    const submitUrl = new URL(await form.getAttribute('action'), this.page.url());
    if (submitUrl.origin !== formUrl.origin
      || submitUrl.pathname !== `/spse/lelang/${this.state.tenderId}/submitbareviu`) {
      throw new Error(`Tujuan submit BA Reviu tidak sesuai: ${submitUrl.pathname}.`);
    }
    const documentDate = await this.page.locator('input[name="tgl_dok_ba"]').inputValue();
    await beforeMutation();
    const prepared = await new FormPaketPage(this.page).uploadSignedFile({
      page: this.page,
      packageId: this.state.tenderId,
      absPath: reviewMinutes,
      prepareOnly: true,
    });
    await form.evaluate((element, value) => {
      const fileId = element.querySelector('#fileId');
      const path = element.querySelector('#path');
      if (!fileId || !path) throw new Error('Form BA Reviu tidak memiliki fileId/path.');
      fileId.value = value.fileId;
      path.value = value.path;
    }, prepared);
    const submitResponse = this.page.waitForResponse(response => (
      response.request().method() === 'POST' && response.url() === submitUrl.href
    ), { timeout: 30000 });
    await form.evaluate(element => element.requestSubmit(element.querySelector('#kirim_pesan')));
    const response = await submitResponse;
    if (response.status() >= 400) throw new Error(`Submit BA Reviu ditolak HTTP ${response.status()}.`);
    await this.page.waitForURL(editUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });
    await this.open();
    const persistedRow = rowFor('Berita Acara Hasil Reviu');
    if (/Tidak ada BA Hasil Reviu/i.test(await persistedRow.innerText())
      || await persistedRow.locator('a[href*="/spse/dl/"], a[href*="/spse/download/ba-reviu-dpp"]').count() === 0) {
      throw new Error('BA reviu belum terlihat pada halaman Tender setelah reload.');
    }
    return {
      file: reviewMinutes,
      documentDate,
      invitationAlreadySent,
      uploadResponseStatus: response.status(),
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString()
    };
  }

  async run({ beforeMutation, onPartial = async () => {} }) {
    const preparation = this.scenario.preparation;
    const missing = missingTenderPreparationInputs(preparation, this.scenario.documents.reviewMinutes);
    if (missing.length) {
      throw new Error(`Data fixture preparation Tender belum lengkap: ${missing.join('; ')}.`);
    }
    await this.open();
    await this.verifyPreparationDocuments();
    const evidence = {};
    if (!this.state.preparationBasics) {
      const basics = await configureTenderBasics(this.page, this.state, this.scenario, beforeMutation);
      evidence.basics = basics;
      await onPartial('preparationBasics', basics);
    }
    if (!this.state.preparationOfferChecklist) {
      const checklist = await configureTenderOfferChecklist(this.page, this.state, this.scenario, beforeMutation);
      evidence.offerChecklist = checklist;
      await onPartial('preparationOfferChecklist', checklist);
    }
    evidence.schedule = await this.configureSchedule(preparation.schedule, beforeMutation);
    await onPartial('preparationSchedule', evidence.schedule);
    evidence.qualification = await this.configureQualification(preparation.qualification, beforeMutation);
    await onPartial('preparationQualification', evidence.qualification);
    evidence.review = await this.configureReview(
      preparation.reviewInvitation,
      this.scenario.documents.reviewMinutes,
      beforeMutation
    );
    await onPartial('preparationReview', evidence.review);
    await this.open();
    const finalText = await this.page.locator('#main').innerText();
    if (/(12|21|22) Tahap, (12|21|22) Tahapan belum memiliki Jadwal/i.test(finalText)) {
      throw new Error('Form Tender masih melaporkan jadwal belum lengkap.');
    }
    return {
      ...evidence,
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString()
    };
  }
}
