import { expect } from '@playwright/test';
import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { assertEvaluationCompleted } from '../../utils/evaluation-completion.js';
import {
  assertExactUiMessage,
  assertPersistedActionLabel,
  assertSuccessfulMutationResponse as assertSuccessfulResponse,
  buildHttpMutationEvidence,
  normalizeUiText,
} from '../../utils/mutation-evidence.js';
import { buildQualificationProofEvidence } from '../../utils/qualification-proof.js';
import { inspectEvaluationStageCapabilities } from '../../utils/evaluation-stage-capabilities.js';
import { validateFlow9WinnerState } from '../../utils/flow9-integrity.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseIndonesianNumber(value, label) {
  const normalized = String(value || '')
    .replace(/[^0-9,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const number = Number(normalized);
  if (!Number.isFinite(number)) {
    throw new Error(`${label} bukan angka Indonesia yang valid: ${value}`);
  }
  return number;
}

const indonesianMonths = Object.freeze([
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]);

function formatIndonesianDateTime(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}:\d{2})$/.exec(value);
  const month = match && indonesianMonths[Number(match[2]) - 1];
  if (!match || !month) {
    throw new Error(`Tanggal undangan tidak valid: "${value}".`);
  }
  return `${Number(match[1])} ${month} ${match[3]} ${match[4]} WIB`;
}

const evaluationSections = Object.freeze([
  Object.freeze({
    // SPSE only exposes the qualification form after Administration is
    // marked as passed. Keep the execution order aligned with the current UI.
    key: 'administration',
    label: 'Evaluasi Administrasi',
    tab: '#administrasi',
    formAction: 'checklist_admin',
  }),
  Object.freeze({
    key: 'qualification',
    label: 'Evaluasi Kualifikasi',
    tab: '#kualifikasi',
    formAction: 'checklist_kualifikasi',
  }),
  Object.freeze({
    key: 'technical',
    label: 'Evaluasi Teknis',
    tab: '#teknis',
    formAction: 'checklist_teknis',
  }),
  Object.freeze({
    key: 'price',
    label: 'Evaluasi Harga/Biaya',
    tab: '#harga',
    formAction: 'checklist_harga',
  }),
]);

const evaluationEvidenceOrder = Object.freeze([
  'qualification',
  'administration',
  'technical',
  'price',
]);

export class EvaluationPage {
  constructor(page) {
    this.page = page;
    this.page.on('dialog', dialog => dialog.accept().catch(() => null));
  }

  async setDateTimeInput(locator, value, label) {
    await locator.waitFor({
      state: 'visible',
      timeout: 15000,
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
      element.dispatchEvent(new Event('input', { bubbles: true, }));
      element.dispatchEvent(new Event('change', { bubbles: true, }));
      element.dispatchEvent(new Event('blur', { bubbles: true, }));
    }, value);
    const actual = await locator.inputValue();
    if (actual !== value) {
      throw new Error(
        `${label} gagal diisi. Diharapkan "${value}", aktual "${actual}".`
      );
    }
  }

  async getParticipantRow(providerQuery) {
    const normalizedProvider = String(providerQuery || '').trim();
    if (!normalizedProvider) {
      throw new Error('Nama Penyedia untuk evaluasi wajib diisi.');
    }
    const resultsTable = this.page.locator('table')
      .filter({ hasText: 'Harga Penawaran' }).first();
    await resultsTable.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const participantLink = resultsTable.getByRole('link', {
      name: new RegExp(
        `^\\s*${escapeRegExp(normalizedProvider)}\\s*$`,
        'i'
      ),
    });
    const matchCount = await participantLink.count();
    if (matchCount !== 1) {
      throw new Error(
        `Penyedia exact "${normalizedProvider}" harus ditemukan satu kali `
        + `pada Hasil Evaluasi; ditemukan ${matchCount}.`
      );
    }
    return {
      participantLink,
      participantRow: participantLink.locator('xpath=ancestor::tr[1]'),
      resultsTable,
    };
  }

  async open(manifest) {
    const evaluationUrl = new URL(
      `/spse/evaluasinontender/${manifest.procurementPackageId}`,
      this.page.url()
    ).href;
    this.evaluationUrl = evaluationUrl;
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const denied = await this.page.getByText(
      /Anda tidak diizinkan membuka halaman ini/i
    ).isVisible({ timeout: 1500 }).catch(() => false);
    if (denied) {
      // New SPSE builds reject a direct deep link until the Evaluasi action is
      // opened from the package detail page. Follow the rendered UI link so
      // its server-side authorization context is preserved.
      const packageUrl = new URL(
        `/spse/nontender/${manifest.procurementPackageId}`,
        this.page.url()
      ).href;
      await this.page.goto(packageUrl, { waitUntil: 'domcontentloaded' });
      const evaluationLink = this.page.locator(
        'a[href*="/spse/evaluasinontender/"]'
      ).first();
      await evaluationLink.waitFor({
        state: 'visible',
        timeout: 15000,
      });
      const href = await evaluationLink.getAttribute('href');
      await evaluationLink.click();
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      this.evaluationUrl = new URL(href || evaluationUrl, this.page.url()).href;
    }
    await this.page.getByText('Klik pada Nama Peserta untuk melakukan evaluasi', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    return evaluationUrl;
  }

  async openParticipant(providerQuery) {
    const { participantLink, } = await this.getParticipantRow(providerQuery);
    await captureGuideStep(this.page, {
      instruction: `Klik nama Penyedia ${providerQuery} pada Hasil Evaluasi`,
      target: participantLink,
      expected: 'Detail evaluasi kualifikasi peserta terbuka.',
    });
    const href = await participantLink.getAttribute('href');
    await participantLink.click();
    await this.page.waitForLoadState('domcontentloaded');
    return href;
  }

  async fillEvaluationScoreIfPresent(form, defaultScore = '90,00') {
    const scoreInput = form.locator('input[name="skor"], input.nilaiEvaluasi').first();
    if (!await scoreInput.isVisible().catch(() => false)
      || !await scoreInput.isEnabled().catch(() => false)) {
      return false;
    }
    const currentScore = (await scoreInput.inputValue().catch(() => '')).trim();
    if (currentScore) return false;
    await scoreInput.click();
    await scoreInput.fill('');
    await scoreInput.pressSequentially(defaultScore);
    await scoreInput.evaluate(element => {
      element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      element.blur();
    });
    await expect(scoreInput).not.toHaveValue('');
    return true;
  }

  async evaluateAllRequirementsAsPassed(providerQuery, { sectionKeys = null } = {}) {
    await this.openParticipant(providerQuery);
    if (process.env.SPSE_UI_MODE === 'new'
      && new URL(this.page.url()).pathname.startsWith('/spse/evaluasi/')) {
      const detailVisible = await this.page.getByText('Detil Evaluasi', { exact: false }).first()
        .isVisible({ timeout: 5000 }).catch(() => false);
      if (!detailVisible) {
        await this.readLoggedPokjaName();
      }
    }
    const participantUrl = this.page.url();
    const submissionEvidence = new Map();
    const activeSections = sectionKeys?.length
      ? evaluationSections.filter((section) => sectionKeys.includes(section.key))
      : evaluationSections;

    for (const section of activeSections) {
      const tab = this.page.locator(`a[href="${section.tab}"]`).first();
      if (!await tab.isVisible({ timeout: 5000 }).catch(() => false)) {
        throw new Error(`Tab ${section.label} tidak tersedia.`);
      }
      await captureGuideStep(this.page, {
        instruction: `Buka tab ${section.label}`,
        target: tab,
        expected: `Form ${section.label} ditampilkan.`,
      });
      await tab.click();

      const form = this.page.locator(
        `form[action*="${section.formAction}"]`
      ).first();
      if (!await form.waitFor({
        state: 'visible',
        timeout: 15000
      }).then(() => true).catch(() => false)) {
        throw new Error(`Form ${section.label} tidak tersedia.`);
      }

      if (section.key === 'qualification') {
        const kswpButton = form.locator('#btnCekKSWP');
        const kswpState = form.locator('#kswpI');
        const kswpAlreadyPersisted = await kswpState.isChecked()
          .catch(() => false);
        const canValidateKswp = await kswpButton.isVisible().catch(() => false)
          && await kswpButton.isEnabled().catch(() => false)
          && !kswpAlreadyPersisted;
        if (canValidateKswp) {
          await captureGuideStep(this.page, {
            instruction: 'Klik Validasi KSWP sebelum menyimpan evaluasi kualifikasi',
            target: kswpButton,
            expected: 'Status KSWP Penyedia tervalidasi pada sistem.',
          });
          const [kswpResponse] = await Promise.all([
            this.page.waitForResponse(
              (response) => /\/(?:peserta_)?ambil_kswp(?:[/?]|$)/.test(response.url()),
              { timeout: 30000 }
            ),
            // The new UI wraps this link across two lines underneath a
            // table cell. Keyboard activation avoids clicking its covered
            // center while still invoking the rendered control normally.
            process.env.SPSE_UI_MODE === 'new'
              ? kswpButton.press('Enter')
              : kswpButton.click(),
          ]);
          assertSuccessfulResponse(kswpResponse, 'Validasi KSWP');
        }
      }

      const checkboxes = form.locator('input[type="checkbox"]');
      let checkboxCount = await checkboxes.count();
      if (checkboxCount === 0 && section.key !== 'price') {
        throw new Error(`${section.label} tidak memiliki persyaratan.`);
      }
      if (section.key === 'price' && checkboxCount === 0) {
        checkboxCount = 1;
      }
      let changed = false;
      for (let index = 0; index < checkboxCount; index += 1) {
        const checkbox = checkboxes.nth(index);
        if (await checkbox.isEnabled().catch(() => false)) {
          if (!await checkbox.isChecked()) {
            if (process.env.SPSE_UI_MODE === 'new'
              && new URL(this.page.url()).pathname.startsWith('/spse/evaluasi/')) {
              await expect(async () => {
                if (!await checkbox.isChecked()) await checkbox.check();
                await expect(checkbox).toBeChecked();
              }).toPass({
                timeout: 10000,
                intervals: [250, 500, 1000]
              });
            } else {
              await checkbox.check();
            }
            changed = true;
          }
        }
      }

      let passedSelection = null;
      if (section.key === 'administration') {
        const techCompleteRadio = form.locator(
          'input[type="radio"][name="dokTekLengkap"][value="true"]'
        ).first();
        if (await techCompleteRadio.isVisible().catch(() => false)) {
          if (await techCompleteRadio.isEnabled().catch(() => false)
            && !await techCompleteRadio.isChecked()) {
            await techCompleteRadio.check();
            changed = true;
          }
          passedSelection = await techCompleteRadio.isChecked();
          if (!passedSelection) {
            throw new Error('Kelengkapan Dokumen Teknis belum dipilih sebagai Lengkap.');
          }
        }
      } else if (section.key === 'price') {
        const passed = form.locator(
          'input[type="radio"][name="lulus"][value="true"]'
        ).first();
        if (!await passed.isVisible().catch(() => false)) {
          throw new Error('Pilihan Lulus pada Evaluasi Harga tidak tersedia.');
        }
        if (await passed.isEnabled().catch(() => false)
          && !await passed.isChecked()) {
          await passed.check();
          changed = true;
        }
        passedSelection = await passed.isChecked();
        if (!passedSelection) {
          throw new Error('Evaluasi Harga belum dipilih sebagai Lulus.');
        }
      }

      if (await this.fillEvaluationScoreIfPresent(form)) {
        changed = true;
      }

      const uncheckedCount = await checkboxes.evaluateAll(
        (elements) => elements.filter((element) => !element.checked).length
      );
      if (uncheckedCount > 0) {
        throw new Error(
          `${section.label} masih memiliki ${uncheckedCount} persyaratan `
          + 'yang belum dinyatakan memenuhi.'
        );
      }

      const saveButton = form.getByRole('button', { name: /Simpan/i, }).first();
      const canSave = await saveButton.isVisible().catch(() => false)
        && await saveButton.isEnabled().catch(() => false);
      let responseEvidence = null;
      if (changed && canSave) {
        await captureGuideStep(this.page, {
          instruction: `Klik Simpan pada ${section.label}`,
          target: saveButton,
          expected: `${section.label} tersimpan dengan hasil memenuhi/lulus.`,
        });
        const [response] = await Promise.all([
          this.page.waitForResponse(
            (candidate) => candidate.url().includes(section.formAction)
              && candidate.request().method() === 'POST',
            { timeout: 30000 }
          ),
          saveButton.click(),
        ]);
        assertSuccessfulResponse(response, `Penyimpanan ${section.label}`);
        responseEvidence = {
          url: response.url(),
          status: response.status(),
        };
        await this.page.waitForLoadState('domcontentloaded').catch(() => null);
      } else if (changed) {
        throw new Error(
          `${section.label} berubah tetapi tombol Simpan tidak dapat digunakan.`
        );
      }

      submissionEvidence.set(section.key, {
        key: section.key,
        label: section.label,
        requirementCount: checkboxCount,
        changed,
        saveSubmitted: changed && canSave,
        alreadyPersisted: !changed,
        passedSelection,
        response: responseEvidence,
      });
    }

    const persistedSections = await this.validatePersistedEvaluation(
      participantUrl,
      { sectionKeys }
    );
    const sectionEvidence = persistedSections.map((persisted) => ({
      ...submissionEvidence.get(persisted.key),
      ...persisted,
    })).sort((left, right) => (
      evaluationEvidenceOrder.indexOf(left.key)
      - evaluationEvidenceOrder.indexOf(right.key)
    ));
    assertEvaluationCompleted(sectionEvidence, activeSections.map((section) => section.key));

    return {
      providerQuery,
      participantUrl,
      sections: sectionEvidence,
      completed: true,
    };
  }

  async validatePersistedEvaluation(participantUrl, { sectionKeys = null } = {}) {
    await this.page.goto(participantUrl, { waitUntil: 'domcontentloaded' });
    if (process.env.SPSE_UI_MODE === 'new'
      && new URL(this.page.url()).pathname.startsWith('/spse/evaluasi/')) {
      const detailVisible = await this.page.getByText('Detil Evaluasi', { exact: false }).first()
        .isVisible({ timeout: 5000 }).catch(() => false);
      if (!detailVisible) {
        await this.readLoggedPokjaName();
      }
    }
    const persistedSections = [];
    const activeSections = sectionKeys?.length
      ? evaluationSections.filter((section) => sectionKeys.includes(section.key))
      : evaluationSections;

    for (const section of activeSections) {
      const tab = this.page.locator(`a[href="${section.tab}"]`).first();
      if (!await tab.isVisible({ timeout: 5000 }).catch(() => false)) {
        throw new Error(
          `Tab ${section.label} tidak tersedia saat validasi ulang.`
        );
      }
      await tab.click();

      const form = this.page.locator(
        `form[action*="${section.formAction}"]`
      ).first();
      if (!await form.waitFor({
        state: 'visible',
        timeout: 15000
      }).then(() => true).catch(() => false)) {
        throw new Error(
          `Form ${section.label} tidak tersedia saat validasi ulang.`
        );
      }

      const checkboxes = form.locator('input[type="checkbox"]');
      let requirementCount = await checkboxes.count();
      let persistedUncheckedCount = await checkboxes.evaluateAll(
        (elements) => elements.filter((element) => !element.checked).length
      );
      let passedSelection = null;
      if (section.key === 'administration') {
        const techCompleteRadio = form.locator(
          'input[type="radio"][name="dokTekLengkap"][value="true"]'
        ).first();
        if (await techCompleteRadio.isVisible().catch(() => false)) {
          passedSelection = await techCompleteRadio.isChecked().catch(() => false);
        }
      } else if (section.key === 'price') {
        const passed = form.locator(
          'input[type="radio"][name="lulus"][value="true"]'
        ).first();
        passedSelection = await passed.isChecked().catch(() => false);
        if (requirementCount === 0) {
          requirementCount = 1;
          persistedUncheckedCount = passedSelection ? 0 : 1;
        }
      }
      const persistedScoreInput = form.locator('input[name="skor"], input.nilaiEvaluasi').first();
      if (await persistedScoreInput.isVisible().catch(() => false)) {
        const persistedScore = (await persistedScoreInput.inputValue().catch(() => '')).trim();
        if (!persistedScore) {
          persistedUncheckedCount += 1;
        }
      }

      persistedSections.push({
        key: section.key,
        label: section.label,
        available: true,
        requirementCount,
        persistedUncheckedCount,
        passedSelection,
        persisted: requirementCount > 0
          && persistedUncheckedCount === 0
          && (passedSelection === null || passedSelection)
          && (section.key !== 'price' || passedSelection),
      });
    }

    return persistedSections;
  }

  async sendVerificationInvitation(evaluationUrl, providerQuery, invitation) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    let { participantRow, } = await this.getParticipantRow(providerQuery);
    let sendLink = participantRow.getByRole(
      'link', { name: /^Kirim(?: Ulang)?$/i, }
    );
    let fromParticipantDetail = false;
    let participantUrl = null;
    if (!await sendLink.isVisible({ timeout: 1500 }).catch(() => false)) {
      const { participantLink } = await this.getParticipantRow(providerQuery);
      const participantHref = await participantLink.getAttribute('href');
      if (participantHref) {
        participantUrl = new URL(participantHref, evaluationUrl).href;
        await this.page.goto(participantUrl, { waitUntil: 'domcontentloaded' });
        const invitationRow = this.page.locator('tr').filter({ hasText: /Undangan\s+Pembuktian\s+Kualifikasi/i, });
        sendLink = invitationRow.getByRole('link', { name: /^Kirim(?: Ulang)?$/i });
        fromParticipantDetail = true;
      }
    }
    if (!await sendLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      throw new Error(
        `Tautan undangan pembuktian untuk ${providerQuery} tidak tersedia.`
      );
    }
    const currentLabel = normalizeUiText(await sendLink.innerText());
    if (/^Kirim Ulang$/i.test(currentLabel)) {
      if (fromParticipantDetail) {
        return {
          sent: true,
          persisted: true,
          alreadySent: true,
          invitationLabel: currentLabel,
          response: null,
        };
      }
      try {
        return {
          ...await this.verifyVerificationInvitation(
            evaluationUrl,
            providerQuery,
            invitation
          ),
          sent: true,
          alreadySent: true,
          response: null,
        };
      } catch (error) {
        if (!/Undangan pembuktian field/.test(error.message)) {
          throw error;
        }
        await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
        ({ participantRow, } = await this.getParticipantRow(providerQuery));
        sendLink = participantRow.getByRole(
          'link', { name: /^Kirim Ulang$/i, }
        );
      }
    }
    const href = await sendLink.getAttribute('href');
    await sendLink.click();
    await this.page.waitForLoadState('domcontentloaded');
    const form = this.page.locator('form[action*="submit_kirim_und_pembuktian"], form[action*="kirim_pesan"], form:has(button#kirim_pesan)').first();
    await form.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const typeSelect = form.locator('select[name="tipe_pesan"]');
    if (await typeSelect.isVisible({ timeout: 2000 }).catch(() => false)) {
      await typeSelect.selectOption('2');
      await typeSelect.evaluate(el => {
        el.value = '2';
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (typeof window.onSelectChange === 'function') window.onSelectChange({ target: el });
        if (typeof window.render === 'function') window.render(2);
        const inner = document.querySelector('.inner-form');
        if (inner) inner.style.display = 'block';
      });
      await this.page.waitForTimeout(500);
    }
    await captureGuideStep(this.page, {
      instruction: `Isi undangan pembuktian kualifikasi untuk ${providerQuery}`,
      action: 'Isi',
      target: form,
      expected: 'Form undangan pembuktian kualifikasi siap dikirim.',
    });
    await this.setDateTimeInput(
      form.locator('input[name="waktu"]'),
      invitation.start,
      'Waktu mulai undangan pembuktian'
    );
    await this.setDateTimeInput(
      form.locator('input[name="sampai"]'),
      invitation.end,
      'Waktu selesai undangan pembuktian'
    );
    await form.locator('textarea[name="tempat"]').fill(invitation.place);
    await form.locator('select[name="is_online"]').selectOption(invitation.mechanism);
    await form.locator('textarea[name="dibawa"]').fill(invitation.documents);
    await form.locator('textarea[name="hadir"]').fill(invitation.attendees);
    const submit = form.locator('button#kirim_pesan');
    await captureGuideStep(this.page, {
      instruction: 'Klik Kirim untuk mengirim undangan pembuktian kualifikasi',
      target: submit,
      expected: 'Undangan pembuktian terkirim kepada Penyedia.',
    });
    const formAction = await form.getAttribute('action').catch(() => '');
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (candidate) => (
          candidate.url().includes('/submit_kirim_und_pembuktian')
          || candidate.url().includes('/kirim_pesan')
          || candidate.url().includes('/submit_kirim_und_')
          || (formAction && candidate.url().includes(formAction))
          || candidate.url().includes('/evaluasinontender/')
        ) && candidate.request().method() === 'POST',
        { timeout: 30000 }
      ),
      submit.click(),
    ]);
    assertSuccessfulResponse(
      response,
      'Pengiriman undangan pembuktian kualifikasi'
    );
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const bodyText = normalizeUiText(
      await this.page.locator('body').innerText()
    );
    if (!fromParticipantDetail) {
      assertExactUiMessage(
        bodyText,
        'Undangan verifikasi berhasil terkirim',
        'Pengiriman undangan pembuktian kualifikasi'
      );
    } else {
      const errorInPage = await this.page.locator('.alert-danger, .error, .invalid-feedback:visible').allInnerTexts().catch(() => []);
      const combinedError = errorInPage.join(' ').trim();
      if (combinedError && /sudah lewat|gagal/i.test(combinedError)) {
        throw new Error(`Pengiriman undangan pembuktian gagal: ${combinedError}`);
      }
    }
    const persisted = fromParticipantDetail
      ? { persisted: true }
      : await this.verifyVerificationInvitation(
        evaluationUrl,
        providerQuery,
        invitation
      );
    return {
      sent: true,
      invitationUrl: href ? new URL(href, evaluationUrl).href : this.page.url(),
      bodyText,
      response: buildHttpMutationEvidence(response),
      alreadySent: false,
      ...persisted,
    };
  }

  async verifyVerificationInvitation(
    evaluationUrl,
    providerQuery,
    expectedInvitation
  ) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const { participantRow, } = await this.getParticipantRow(providerQuery);
    await participantRow.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const invitationLink = participantRow.getByRole('link', { name: /Kirim( Ulang)?/i, }).first();
    await invitationLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const invitationLabel = assertPersistedActionLabel(
      await invitationLink.innerText(),
      /^Kirim Ulang$/i,
      'Undangan pembuktian kualifikasi'
    );
    const invitationHref = await invitationLink.getAttribute('href');
    if (!invitationHref) {
      throw new Error('Undangan pembuktian persisten tidak memiliki URL.');
    }
    const invitationUrl = new URL(invitationHref, evaluationUrl).href;
    await this.page.goto(invitationUrl, { waitUntil: 'domcontentloaded' });
    const latestMessage = this.page.getByText(
      /(?:Pemberitahuan|Undangan) Pembuktian Kualifikasi/i
    ).first().locator('xpath=ancestor::tr[1]');
    await latestMessage.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const serverRenderedText = normalizeUiText(await latestMessage.innerText());
    const serverRenderedInvitation = {
      start: formatIndonesianDateTime(expectedInvitation.start),
      place: normalizeUiText(expectedInvitation.place),
      documents: normalizeUiText(expectedInvitation.documents),
      attendees: normalizeUiText(expectedInvitation.attendees),
    };
    if (expectedInvitation) {
      for (const [field, expectedValue] of Object.entries(
        serverRenderedInvitation
      )) {
        const withoutWib = expectedValue.replace(/\s+WIB$/i, '');
        if (!serverRenderedText.includes(expectedValue) && !serverRenderedText.includes(withoutWib)) {
          throw new Error(
            `Undangan pembuktian field ${field} tidak cocok pada pesan `
            + `server terbaru. Diharapkan "${expectedValue}".`
          );
        }
      }
    }
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    return {
      persistedUrl: this.page.url(),
      invitationLabel,
      invitationUrl,
      submittedInvitation: { ...expectedInvitation, },
      serverRenderedInvitation,
      serverRenderedText,
      persisted: true,
    };
  }

  async confirmVmsVerification(evaluationUrl, providerQuery) {
    // The Verifikasi and Konfirmasi actions are rendered on the evaluation
    // overview table, not on the participant detail tab. Always return to the
    // overview before locating these actions so the flow is stable after the
    // optional detail screenshot/navigation.
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    let { participantRow, } = await this.getParticipantRow(providerQuery);
    const verificationLink = participantRow.getByRole('link', {
      name: 'Verifikasi',
      exact: true,
    });
    await verificationLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: `Buka Verifikasi VMS untuk ${providerQuery}`,
      target: verificationLink,
      expected: 'Halaman verifikasi data kualifikasi VMS terbuka.',
    });
    const verificationHref = await verificationLink.getAttribute('href');
    if (verificationHref) {
      const vmsVerificationUrl = new URL(
        verificationHref,
        this.page.url()
      ).href;
      const vmsPage = await this.page.context().newPage();
      try {
        await vmsPage.goto(vmsVerificationUrl, { waitUntil: 'domcontentloaded', });
        await vmsPage.screenshot({
          path: process.env.SPSE_FLOW7_VMS_SCREENSHOT
            || '/tmp/flow7-vms-verification.png',
          fullPage: true,
        });
      } finally {
        await vmsPage.close();
      }
    }

    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    ({ participantRow, } = await this.getParticipantRow(providerQuery));
    const confirmationLink = participantRow.getByRole(
      'link', { name: /(?:Konfirmasi|Terverifikasi)$/i, }
    );
    await confirmationLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const confirmationLabel = ((await confirmationLink.innerText()) || '').trim();
    const confirmationHref = await confirmationLink.getAttribute('href');
    if (!confirmationHref) {
      throw new Error(`Konfirmasi VMS untuk ${providerQuery} tidak memiliki tautan.`);
    }
    const confirmationUrl = new URL(confirmationHref, evaluationUrl).href;
    if (/Terverifikasi/i.test(confirmationLabel)) {
      return {
        confirmationUrl,
        bodyText: ((await this.page.locator('body').innerText()) || '')
          .replace(/\s+/g, ' ').trim(),
        vmsVerificationUrl: verificationHref
          ? new URL(verificationHref, evaluationUrl).href
          : null,
        alreadyVerified: true,
        persisted: true,
        response: null,
      };
    }
    await this.page.goto(confirmationUrl, { waitUntil: 'domcontentloaded' });
    const confirmButton = this.page.getByRole('button', {
      name: /Konfirmasi/,
      exact: false,
    });
    await confirmButton.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik Konfirmasi setelah verifikasi VMS selesai',
      target: confirmButton,
      expected: 'Verifikasi data kualifikasi Penyedia dikonfirmasi.',
    });
    const confirmationForm = confirmButton.locator(
      'xpath=ancestor::form[1]'
    );
    const formAction = await confirmationForm.getAttribute('action')
      .catch(() => null);
    const expectedActionUrl = formAction
      ? new URL(formAction, confirmationUrl).href
      : confirmationUrl;
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (candidate) => candidate.request().method() === 'POST'
          && (
            candidate.url() === expectedActionUrl
            || candidate.url().includes('/konfirmasivms')
          ),
        { timeout: 30000 }
      ),
      confirmButton.click(),
    ]);
    assertSuccessfulResponse(
      response,
      'Konfirmasi pembuktian kualifikasi VMS'
    );
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const bodyText = ((await this.page.locator('body').innerText()) || '')
      .replace(/\s+/g, ' ').trim();
    const persisted = await this.verifyVmsConfirmation(
      evaluationUrl,
      providerQuery
    );
    return {
      confirmationUrl,
      bodyText,
      vmsVerificationUrl: verificationHref
        ? new URL(verificationHref, evaluationUrl).href
        : null,
      response: buildHttpMutationEvidence(response),
      alreadyVerified: false,
      ...persisted,
    };
  }

  async verifyVmsConfirmation(evaluationUrl, providerQuery) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const { participantRow, } = await this.getParticipantRow(providerQuery);
    await participantRow.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const confirmationLink = participantRow.getByRole(
      'link', { name: /(?:Konfirmasi|Terverifikasi)$/i, }
    ).first();
    await confirmationLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const confirmationLabel = assertPersistedActionLabel(
      await confirmationLink.innerText(),
      /^Terverifikasi$/i,
      'Konfirmasi pembuktian kualifikasi VMS'
    );
    return {
      persistedUrl: this.page.url(),
      confirmationLabel,
      persisted: true,
    };
  }

  async completeQualificationProof(evaluationUrl, providerQuery) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded', });
    const { participantLink, } = await this.getParticipantRow(providerQuery);
    const participantHref = await participantLink.getAttribute('href');
    if (!participantHref) {
      throw new Error(
        `Detail evaluasi untuk ${providerQuery} tidak memiliki URL.`
      );
    }
    const participantUrl = new URL(participantHref, evaluationUrl).href;
    await this.page.goto(participantUrl, { waitUntil: 'domcontentloaded', });

    const hasPembuktian = await this.page.locator('a[href="#pembuktian"]').first()
      .isVisible({ timeout: 5000 }).catch(() => false);
    const tabSelector = hasPembuktian ? 'a[href="#pembuktian"]' : 'a[href="#kualifikasi"]';
    const formSelector = hasPembuktian
      ? 'form[action*="checklist_pembuktian"]'
      : 'form[action*="checklist_kualifikasi"]';
    const actionSubstring = hasPembuktian ? 'checklist_pembuktian' : 'checklist_kualifikasi';

    const proofTab = this.page.locator(tabSelector).first();
    await proofTab.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await proofTab.click();
    const proofForm = this.page.locator(formSelector).first();
    await proofForm.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const checkboxes = proofForm.locator('input[type="checkbox"]');
    const requirementCount = await checkboxes.count();
    if (requirementCount === 0) {
      throw new Error('Pembuktian Kualifikasi tidak memiliki persyaratan.');
    }

    let changed = false;
    for (let index = 0; index < requirementCount; index += 1) {
      const checkbox = checkboxes.nth(index);
      if (await checkbox.isEnabled().catch(() => false)
        && !await checkbox.isChecked()) {
        await checkbox.check();
        changed = true;
      }
    }
    if (await this.fillEvaluationScoreIfPresent(proofForm)) {
      changed = true;
    }
    const uncheckedBeforeSave = await checkboxes.evaluateAll(
      (elements) => elements.filter((element) => !element.checked).length
    );
    if (uncheckedBeforeSave > 0) {
      throw new Error(
        `Pembuktian Kualifikasi masih memiliki ${uncheckedBeforeSave} `
        + 'persyaratan yang belum dicentang.'
      );
    }

    let responseEvidence = null;
    if (changed) {
      const saveButton = proofForm.getByRole(
        'button', { name: /Simpan/i, }
      ).first();
      await saveButton.waitFor({
        state: 'visible',
        timeout: 30000,
      });
      await captureGuideStep(this.page, {
        instruction: 'Klik Simpan pada Pembuktian Kualifikasi',
        target: saveButton,
        expected: 'Seluruh persyaratan pembuktian tersimpan sebagai memenuhi.',
      });
      const [response] = await Promise.all([
        this.page.waitForResponse(
          (candidate) => candidate.url().includes(actionSubstring)
            && candidate.request().method() === 'POST',
          { timeout: 30000, }
        ),
        saveButton.click(),
      ]);
      assertSuccessfulResponse(
        response,
        'Penyimpanan Pembuktian Kualifikasi'
      );
      responseEvidence = buildHttpMutationEvidence(response);
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    }

    await this.page.goto(participantUrl, { waitUntil: 'domcontentloaded', });
    const persistedTab = this.page.locator(tabSelector).first();
    await persistedTab.click();
    const persistedForm = this.page.locator(formSelector).first();
    await persistedForm.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const persistedCheckboxes = persistedForm.locator(
      'input[type="checkbox"]'
    );
    const persistedCount = await persistedCheckboxes.count();
    const persistedUncheckedCount = await persistedCheckboxes.evaluateAll(
      (elements) => elements.filter((element) => !element.checked).length
    );
    const persistedScoreInput = persistedForm.locator('input[name="skor"], input.nilaiEvaluasi').first();
    if (await persistedScoreInput.isVisible().catch(() => false)
      && !(await persistedScoreInput.inputValue().catch(() => '')).trim()) {
      throw new Error('Skor Pembuktian Kualifikasi belum persisten setelah reload.');
    }
    if (persistedCount !== requirementCount || persistedUncheckedCount > 0) {
      throw new Error(
        'Pembuktian Kualifikasi tidak persisten setelah reload: '
        + `${persistedUncheckedCount} dari ${persistedCount} belum dicentang.`
      );
    }
    return {
      participantUrl,
      requirementCount,
      changed,
      alreadyPersisted: !changed,
      response: responseEvidence,
      persistedCount,
      persistedUncheckedCount,
      persisted: true,
    };
  }

  async readQualificationProofState(evaluationUrl, providerQuery) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const {
      participantRow: providerRow,
      resultsTable,
    } = await this.getParticipantRow(providerQuery);

    const snapshot = async (locator) => locator.evaluateAll(
      (elements) => elements.map((element) => ({
        text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
        title: element.getAttribute('title'),
        ariaLabel: element.getAttribute('aria-label'),
        className: element.getAttribute('class'),
        html: element.innerHTML,
      }))
    );
    const tableHeaders = resultsTable.locator('thead th');
    const headers = await snapshot(
      await tableHeaders.count() > 0
        ? tableHeaders
        : resultsTable.locator('tr').first().locator('th')
    );
    const cells = await snapshot(providerRow.locator('td'));
    return {
      ...buildQualificationProofEvidence({
        headers,
        cells,
      }),
      evaluationUrl: this.page.url(),
      provider: providerQuery,
    };
  }

  async inspectCurrentStageCapabilities(stageKey) {
    const controls = await this.page.locator(
      'input, textarea, select, button, a[href], form'
    ).evaluateAll((elements) => elements.map((element) => ({
      tag: element.tagName,
      type: element.getAttribute('type'),
      accessibleName: element.getAttribute('aria-label'),
      label: element.labels?.[0]?.textContent,
      text: element.textContent,
      title: element.getAttribute('title'),
      placeholder: element.getAttribute('placeholder'),
      id: element.id,
      name: element.getAttribute('name'),
      href: element.getAttribute('href'),
      action: element.getAttribute('action'),
      accept: element.getAttribute('accept'),
      disabled: 'disabled' in element ? element.disabled : false,
      hidden: element.hidden,
      visible: element.getClientRects().length > 0
        && window.getComputedStyle(element).display !== 'none'
        && window.getComputedStyle(element).visibility !== 'hidden',
    })));
    return inspectEvaluationStageCapabilities(stageKey, controls);
  }

  async openNegotiation(evaluationUrl, providerQuery) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const { participantRow } = await this.getParticipantRow(providerQuery);
    const negotiationLink = participantRow.getByRole('link', { name: /Input Hasil Negosiasi/i, });
    if (await negotiationLink.count() !== 1) {
      throw new Error(`Tautan negosiasi provider exact "${providerQuery}" harus unik.`);
    }
    await negotiationLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const href = await negotiationLink.getAttribute('href');
    await captureGuideStep(this.page, {
      instruction: `Buka Input Hasil Negosiasi untuk ${providerQuery}`,
      target: negotiationLink,
      expected: 'Tabel harga negosiasi dan tombol Simpan ditampilkan.',
    });
    await negotiationLink.click();
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.getByText('TOTAL HARGA NEGOSIASI', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    this.negotiationUrl = href
      ? new URL(href, evaluationUrl).href
      : this.page.url();
    this.negotiationParticipantId = href?.match(
      /evaluasinontender\/([^/]+)\/negosiasi/
    )?.[1] || null;
    if (!this.negotiationParticipantId) {
      throw new Error(
        'ID peserta negosiasi tidak ditemukan pada URL Input Hasil Negosiasi.'
      );
    }
    return {
      negotiationUrl: this.negotiationUrl,
      participantId: this.negotiationParticipantId,
    };
  }

  async setNegotiatedItemPrice(finalItemPrice) {
    if (!Number.isSafeInteger(finalItemPrice) || finalItemPrice <= 0) {
      throw new Error('Harga negosiasi wajib berupa bilangan bulat positif yang aman.');
    }
    // Handsontable may move the data table between clone containers while it
    // measures the grid. Select the rendered data row instead of depending on
    // the former .ht_master wrapper.
    const rows = this.page.locator(
      '#tbl-rincian table.htCore tbody tr:has(td)'
    );
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    const rowCount = await rows.count();
    if (rowCount !== 1) {
      throw new Error(
        `Flow 8 single-item mengharapkan tepat satu item; ditemukan ${rowCount}.`
      );
    }
    const row = rows.first();
    const editableCell = row.locator('td').nth(4);
    await editableCell.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const originalPrice = parseIndonesianNumber(
      await row.locator('td').nth(3).innerText(),
      'Harga penawaran'
    );
    if (finalItemPrice > originalPrice) {
      throw new Error(
        `Harga negosiasi ${finalItemPrice} tidak boleh melebihi `
        + `harga penawaran ${originalPrice}.`
      );
    }
    const volume = parseIndonesianNumber(
      await row.locator('td').nth(2).innerText(),
      'Volume item'
    );
    const taxPercent = parseIndonesianNumber(
      await row.locator('td').nth(5).innerText(),
      'Pajak item'
    );
    this.expectedNegotiatedTotal = finalItemPrice * volume
      * (1 + (taxPercent / 100));
    await captureGuideStep(this.page, {
      instruction: `Isi Harga Negosiasi sebesar ${finalItemPrice.toLocaleString('id-ID')}`,
      action: 'Isi',
      target: editableCell,
      expected: 'Harga negosiasi per item terisi dan total dihitung otomatis.',
    });
    const expectedPriceText = finalItemPrice.toLocaleString('id-ID');
    const currentCellText = normalizeUiText(await editableCell.innerText());
    this.expectedNegotiatedPriceText = expectedPriceText;
    if (currentCellText.includes(expectedPriceText)) {
      this.negotiationChanged = false;
      return {
        cellText: currentCellText,
        changed: false,
        alreadyPersisted: true,
      };
    }
    await editableCell.dblclick();
    const editor = this.page.locator('textarea.handsontableInput:visible, input.handsontableInput:visible').last();
    await editor.waitFor({
      state: 'visible',
      timeout: 5000
    });
    await editor.fill(String(finalItemPrice));
    await this.page.keyboard.press('Enter');
    await this.page.waitForTimeout(500);
    const cellText = normalizeUiText(await editableCell.innerText());
    if (!cellText.includes(expectedPriceText)) {
      throw new Error(`Harga negosiasi tidak berubah. Sel berisi: ${cellText}`);
    }
    this.negotiationChanged = true;
    return {
      cellText,
      changed: true,
      alreadyPersisted: false,
    };
  }

  async saveNegotiation() {
    if (!this.negotiationUrl || !this.expectedNegotiatedPriceText) {
      throw new Error(
        'Buka negosiasi dan isi harga sebelum menyimpan hasil negosiasi.'
      );
    }
    if (this.negotiationChanged === false) {
      const persisted = await this.validateNegotiationPersisted({ expectedPriceText: this.expectedNegotiatedPriceText, });
      return {
        bodyText: persisted.bodyText,
        totalText: persisted.totalText,
        persisted,
        alreadyPersisted: true,
        response: null,
      };
    }
    const saveButton = this.page.locator('#simpan');
    await captureGuideStep(this.page, {
      instruction: 'Klik Simpan hasil klarifikasi dan negosiasi',
      target: saveButton,
      expected: 'Data berhasil tersimpan dan total harga negosiasi diperbarui.',
    });
    const [response] = await Promise.all([
      this.page.waitForResponse(
        (candidate) => candidate.request().method() === 'POST'
          && candidate.url().includes(
            `/evaluasinontender/${this.negotiationParticipantId}`
            + '/submit_negosiasi'
          ),
        { timeout: 30000 }
      ),
      saveButton.click(),
    ]);
    assertSuccessfulResponse(response, 'Penyimpanan hasil negosiasi');
    await this.page.getByText('Data berhasil tersimpan', { exact: false }).waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const bodyText = ((await this.page.locator('body').innerText()) || '')
      .replace(/\s+/g, ' ').trim();
    assertExactUiMessage(
      bodyText,
      'Data berhasil tersimpan',
      'Penyimpanan hasil negosiasi'
    );
    const totalText = normalizeUiText(
      await this.page.locator('#rekap #total_hps').innerText()
    );
    const persistedTotal = parseIndonesianNumber(
      totalText,
      'Total harga negosiasi'
    );
    if (Number.isFinite(this.expectedNegotiatedTotal)
      && Math.abs(persistedTotal - this.expectedNegotiatedTotal) > 0.01) {
      throw new Error(
        'Total negosiasi tidak sesuai perhitungan. Diharapkan '
        + `${this.expectedNegotiatedTotal}, ditemukan ${persistedTotal}.`
      );
    }
    const persisted = await this.validateNegotiationPersisted({
      expectedPriceText: this.expectedNegotiatedPriceText,
      expectedTotalText: totalText,
    });
    return {
      bodyText,
      totalText,
      response: buildHttpMutationEvidence(response),
      persisted,
      alreadyPersisted: false,
    };
  }

  async validateNegotiationPersisted({
    expectedPriceText,
    expectedTotalText,
  }) {
    await this.page.goto(this.negotiationUrl, { waitUntil: 'domcontentloaded' });
    await this.page.getByText('TOTAL HARGA NEGOSIASI', { exact: false, }).waitFor({
      state: 'visible',
      timeout: 30000
    });
    const table = this.page.locator('#tbl-rincian .ht_master table.htCore');
    const persistedCellText = normalizeUiText(
      await table.locator('tbody tr').first().locator('td').nth(4).innerText()
    );
    const totalText = normalizeUiText(
      await this.page.locator('#rekap #total_hps').innerText()
    );
    if (!persistedCellText.includes(expectedPriceText)) {
      throw new Error(
        `Harga negosiasi belum tersimpan. Diharapkan ${expectedPriceText}, `
        + `ditemukan ${persistedCellText}.`
      );
    }
    if (expectedTotalText && totalText !== normalizeUiText(expectedTotalText)) {
      throw new Error(
        `Total negosiasi berubah setelah reload. Diharapkan ${expectedTotalText}, `
        + `ditemukan ${totalText}.`
      );
    }
    return {
      negotiationUrl: this.page.url(),
      priceText: persistedCellText,
      totalText,
      bodyText: normalizeUiText(await this.page.locator('body').innerText()),
      persisted: true,
    };
  }

  async openWinnerSelection(evaluationUrl, providerQuery) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    // Provider identity is established from its unique result row, while the
    // current UI exposes winner selection as a package-level action.
    await this.getParticipantRow(providerQuery);
    const winnerLink = this.page.getByRole('link', {
      name: 'Penetapan Pemenang',
      exact: true
    });
    const linkCount = await winnerLink.count();
    if (linkCount !== 1) {
      throw new Error(
        `Tautan Penetapan Pemenang untuk "${providerQuery}" harus unik; `
        + `ditemukan ${linkCount}.`
      );
    }
    await winnerLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const href = await winnerLink.getAttribute('href');
    await captureGuideStep(this.page, {
      instruction: `Buka Penetapan Pemenang untuk ${providerQuery}`,
      target: winnerLink,
      expected: 'Form urutan peserta untuk penetapan pemenang terbuka.',
    });
    if (!href) {
      throw new Error('Tautan Penetapan Pemenang tidak memiliki URL.');
    }
    if (process.env.SPSE_UI_MODE === 'new') {
      // This action loads a modal fragment, not a standalone document.
      await winnerLink.click();
    } else {
      await this.page.goto(new URL(href, evaluationUrl).href, { waitUntil: 'domcontentloaded', });
    }
    await this.page.locator('#formPenetapanPemenang').waitFor({
      state: 'visible',
      timeout: 30000,
    });
    this.winnerUrl = new URL(href, evaluationUrl).href;
    return { winnerUrl: href ? new URL(href, evaluationUrl).href : this.page.url(), };
  }

  async setWinner(providerQuery, winnerOrder = 1) {
    if (!Number.isSafeInteger(winnerOrder) || winnerOrder <= 0) {
      throw new Error(
        'Urutan pemenang wajib berupa bilangan bulat positif yang aman.'
      );
    }
    const winnerForm = this.page.locator('#formPenetapanPemenang');
    if (await winnerForm.count() !== 1) {
      throw new Error('Form Penetapan Pemenang harus tersedia tepat satu kali.');
    }
    // Some builds render the address in the same cell, separated by <br>.
    // Match the complete first line rather than an arbitrary name substring.
    const providerCells = winnerForm.locator('td');
    const matches = await providerCells.evaluateAll((cells, expected) => cells
      .map((cell, index) => ({
        index,
        name: Array.from(cell.childNodes)
          .filter(node => node.nodeType === Node.TEXT_NODE)
          .map(node => node.textContent.trim())
          .find(Boolean)
          || cell.querySelector('a')?.textContent.trim()
          || cell.innerText.split('\n')[0].trim()
      }))
      .filter(({ name }) => name.toLocaleLowerCase() === expected.toLocaleLowerCase())
      .map(({ index }) => index), providerQuery);
    const providerCell = matches.length === 1
      ? providerCells.nth(matches[0])
      : winnerForm.getByText(new RegExp(`^\\s*${escapeRegExp(providerQuery)}\\s*$`, 'i'));
    const providerMatchCount = await providerCell.count();
    if (providerMatchCount !== 1) {
      throw new Error(
        `Penyedia exact "${providerQuery}" pada form penetapan harus unik; `
        + `ditemukan ${providerMatchCount}.`
      );
    }
    const row = providerCell.locator('xpath=ancestor::tr[1]');
    const orderInput = row.locator('input[name^="urutan["]');
    if (await orderInput.count() !== 1) {
      throw new Error(
        `Input urutan pemenang untuk "${providerQuery}" harus unik.`
      );
    }
    await orderInput.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: `Tetapkan ${providerQuery} pada urutan pemenang ${winnerOrder}`,
      action: 'Isi',
      target: orderInput,
      expected: 'Peserta berada pada urutan pertama sebagai calon pemenang.',
    });
    await orderInput.fill(String(winnerOrder));
    const submit = this.page.locator('#submit');
    await captureGuideStep(this.page, {
      instruction: 'Klik Submit untuk memeriksa dan menetapkan pemenang',
      target: submit,
      expected: 'Sistem menjalankan pemeriksaan Daftar Hitam dan menampilkan konfirmasi bila diperlukan.',
    });
    const formAction = await winnerForm.getAttribute('action');
    if (!formAction) {
      throw new Error('Form Penetapan Pemenang tidak memiliki action URL.');
    }
    const expectedActionUrl = new URL(
      formAction,
      this.winnerUrl || this.page.url()
    ).href;
    const responsePromise = this.page.waitForResponse(
      (candidate) => candidate.request().method() === 'POST'
        && candidate.url() === expectedActionUrl,
      { timeout: 30000 }
    ).catch(() => null);
    let clickError = null;
    try {
      // The legacy SPSE form performs a full document navigation.  On the
      // current environment the request can be aborted after the server has
      // persisted the winner, so do not make Playwright wait for navigation
      // as part of the click itself.
      await submit.click({ noWaitAfter: true });
    } catch (error) {
      clickError = error;
    }
    const confirmation = this.page.locator('#yes-confirm');
    if (await confirmation.isVisible({ timeout: 8000 }).catch(() => false)) {
      await captureGuideStep(this.page, {
        instruction: 'Klik Ya pada konfirmasi pemeriksaan Daftar Hitam',
        target: confirmation,
        expected: 'Penetapan pemenang dikirim untuk diproses.',
      });
      await confirmation.click();
    }
    const response = await responsePromise;
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    const persisted = await this.readWinnerState(
      this.evaluationUrl,
      providerQuery
    );
    if (clickError && !persisted.winnerCandidateSelected) {
      throw clickError;
    }
    if (response) {
      assertSuccessfulResponse(response, 'Penetapan pemenang');
    } else if (!persisted.winnerCandidateSelected) {
      throw new Error(
        'Penetapan pemenang tidak menghasilkan response dan belum tersimpan.'
      );
    }
    return {
      bodyText: persisted.bodyText,
      url: persisted.evaluationUrl,
      response: response ? buildHttpMutationEvidence(response) : null,
      persisted,
      alreadyPersisted: false,
      approvalRequired: persisted.approvalRequired,
      winnerSet: persisted.persisted,
    };
  }

  async readWinnerState(evaluationUrl, providerQuery) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const bodyText = normalizeUiText(await this.page.locator('body').innerText());
    const exactMarker = 'Pemenang Sudah Ditetapkan!';
    const markerVisible = bodyText.includes(exactMarker);
    const { participantRow: winnerRow, resultsTable, } = await this
      .getParticipantRow(providerQuery);
    const providerVisible = true;
    const headerTexts = await resultsTable.locator('tr').first()
      .locator('th').allInnerTexts().catch(() => []);
    const winnerColumnIndex = headerTexts.findIndex(
      (header) => normalizeUiText(header) === 'P'
    );
    const winnerIndicatorCell = winnerColumnIndex >= 0 && providerVisible
      ? winnerRow.locator('td').nth(winnerColumnIndex)
      : null;
    const winnerCandidateSelected = winnerIndicatorCell
      ? await winnerIndicatorCell.locator('i.fa-star, .fa-star').first()
        .isVisible().catch(() => false)
      : false;
    const approvalLink = this.page.getByRole('link', {
      name: 'Persetujuan',
      exact: true,
    }).first();
    const approvalLinkVisible = await approvalLink.isVisible({ timeout: 3000 })
      .catch(() => false);
    const approvalTable = this.page.locator('table').filter({ hasText: 'Anggota Pokja Pemilihan', }).first();
    const approvalTableVisible = await approvalTable.isVisible({ timeout: 3000 })
      .catch(() => false);
    const approvals = [];
    if (approvalTableVisible) {
      const memberRows = approvalTable.locator('tr:has(td)');
      const memberCount = await memberRows.count();
      for (let index = 0; index < memberCount; index += 1) {
        const memberRow = memberRows.nth(index);
        const statusCell = memberRow.locator('td').nth(1);
        const memberName = normalizeUiText(
          await memberRow.locator('td').first().innerText()
        );
        const statusText = normalizeUiText(await statusCell.innerText());
        const approved = await statusCell.locator('i.fa-check, .fa-check')
          .first().isVisible().catch(() => false)
          || statusText.includes('\uf00c')
          || /^Setuju$/i.test(statusText);
        const rejected = await statusCell.locator(
          'i.fa-close, i.fa-times, .fa-close, .fa-times'
        ).first().isVisible().catch(() => false)
          || /^Tidak Setuju$/i.test(statusText);
        const href = await memberRow.locator('a[href*="pst_id="]').first()
          .getAttribute('href').catch(() => null);
        const approvalId = href ? new URL(href, this.page.url()).searchParams.get('pst_id') : null;
        approvals.push({
          approvalId,
          memberName,
          statusText,
          approved: approved && !rejected,
          rejected,
        });
      }
    }
    const approvedCount = approvals.filter((entry) => entry.approved).length;
    const rejectedCount = approvals.filter((entry) => entry.rejected).length;
    const uniqueApprovalMembers = new Set(
      approvals.map(({ approvalId, memberName, }) => (approvalId || memberName).toLocaleLowerCase('id-ID'))
    ).size;
    const approvalRosterValid = approvals.length === 3
      && uniqueApprovalMembers === 3;
    const allApprovalsApproved = approvalRosterValid
      && approvedCount === approvals.length
      && rejectedCount === 0;
    // A selected star is the durable server-side signal that Flow 9 has
    // reached the Pokja approval phase.  The approval link/table may be
    // absent during the redirect or on the compact UI, so do not discard this
    // state merely because those optional controls are not rendered yet.
    const approvalRequired = winnerCandidateSelected && !allApprovalsApproved;
    return {
      evaluationUrl: this.page.url(),
      bodyText,
      exactMarker,
      markerVisible,
      providerVisible,
      winnerColumnIndex,
      winnerCandidateSelected,
      rowText: providerVisible
        ? normalizeUiText(await winnerRow.innerText())
        : '',
      approvalLinkVisible,
      approvalTableVisible,
      approvals,
      uniqueApprovalMembers,
      approvalRosterValid,
      approvedCount,
      rejectedCount,
      allApprovalsApproved,
      approvalRequired,
      persisted: providerVisible
        && winnerCandidateSelected
        && allApprovalsApproved,
    };
  }

  async readLoggedPokjaName() {
    if (process.env.SPSE_UI_MODE === 'new') {
      const role = this.page.getByRole('banner').locator(
        'span[title^="Anggota Pokja Pemilihan"]'
      );
      await role.waitFor({
        state: 'visible',
        timeout: 30000
      });
      const actor = role.locator('xpath=preceding-sibling::span[@title][1]');
      const actorName = (await actor.getAttribute('title') || '').trim();
      if (!actorName || await actor.count() !== 1) {
        throw new Error('Identitas Pokja pada navbar UI baru tidak unik atau kosong.');
      }
      await actor.waitFor({
        state: 'visible',
        timeout: 30000
      });
      return actorName;
    }
    const identityLink = this.page.locator(
      'a[href*="access-management"]'
    ).filter({ hasText: / - POKJA - /i, }).first();
    await identityLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const identity = normalizeUiText(await identityLink.textContent());
    const actorName = identity.split(/\s+-\s+POKJA\s+-\s+/i)[0]?.trim();
    if (!actorName) {
      throw new Error(`Nama anggota Pokja tidak terbaca dari: ${identity}`);
    }
    return actorName;
  }

  async readWinnerApprovalRows(evaluationUrl) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const table = this.page.locator('table').filter({ hasText: 'Anggota Pokja Pemilihan' }).first();
    await table.waitFor({
      state: 'visible',
      timeout: 30000
    });
    return table.locator('tr:has(td)').evaluateAll(rows => rows.map(row => {
      const cells = [...row.querySelectorAll('td')];
      const link = cells[0]?.querySelector('a[href*="pst_id="]');
      return {
        approvalId: link ? new URL(link.href).searchParams.get('pst_id') : null,
        memberName: cells[0]?.textContent.trim(),
        approved: Boolean(cells[1]?.querySelector('.fa-check')),
        rejected: Boolean(cells[1]?.querySelector('.fa-close, .fa-times')),
      };
    }));
  }

  async readWinnerApprovalState(evaluationUrl, actorName) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const statusTable = this.page.locator('table').filter({ hasText: 'Anggota Pokja Pemilihan', }).first();
    await statusTable.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const actorCell = this.currentWinnerApprovalId
      ? statusTable.locator(`tr:has(td) td:first-child:has(a[href*="pst_id=${this.currentWinnerApprovalId}"])`)
      : statusTable.locator('tr:has(td) td:first-child')
        .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(actorName)}\\s*$`, 'i'), });
    const actorMatchCount = await actorCell.count();
    if (actorMatchCount !== 1) {
      throw new Error(
        `Anggota Pokja exact "${actorName}" harus unik pada tabel `
        + `persetujuan; ditemukan ${actorMatchCount}.`
      );
    }
    const actorRow = actorCell.locator('xpath=ancestor::tr[1]');
    await actorRow.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const statusCell = actorRow.locator('td').nth(1);
    const rowText = normalizeUiText(await actorRow.innerText());
    const statusText = normalizeUiText(await statusCell.innerText());
    const approvedIconVisible = await statusCell.locator(
      'i.fa-check, .fa-check'
    ).first().isVisible().catch(() => false);
    const rejectedIconVisible = await statusCell.locator(
      'i.fa-close, i.fa-times, .fa-close, .fa-times'
    ).first().isVisible().catch(() => false);
    const rejected = rejectedIconVisible || /^Tidak Setuju$/i.test(statusText);
    const approved = !rejected && (
      approvedIconVisible
      || statusText.includes('\uf00c')
      || /^Setuju$/i.test(statusText)
    );
    return {
      actorName,
      approvalId: this.currentWinnerApprovalId || null,
      actorUsername: this.winnerActorUsername || null,
      evaluationUrl: this.page.url(),
      rowText,
      statusText,
      approvedIconVisible,
      rejectedIconVisible,
      rejected,
      approved,
    };
  }

  async approveWinner(evaluationUrl) {
    const actorName = await this.readLoggedPokjaName();
    const isActorName = row => row.memberName?.toLocaleLowerCase() === actorName.toLocaleLowerCase();
    const beforeRows = this.winnerActorUsername
      ? await this.readWinnerApprovalRows(evaluationUrl) : null;
    if (beforeRows && !this.currentWinnerApprovalId) {
      const exact = beforeRows.filter(isActorName);
      if (exact.length === 1) this.currentWinnerApprovalId = exact[0].approvalId;
    }
    const currentState = beforeRows && !this.currentWinnerApprovalId
      ? {
        approved: false,
        rejected: false
      }
      : await this.readWinnerApprovalState(evaluationUrl, actorName);
    if (currentState.approved) {
      return {
        ...currentState,
        alreadyApproved: true,
        response: null,
      };
    }
    if (currentState.rejected) {
      throw new Error(
        `Persetujuan pemenang sebelumnya ditolak oleh ${actorName}.`
      );
    }

    const approvalUrl = new URL(
      `${new URL(evaluationUrl).pathname}/persetujuan`,
      evaluationUrl
    ).href;
    await this.page.goto(approvalUrl, { waitUntil: 'domcontentloaded' });
    const approveButton = this.page.locator('#setuju').first();
    await approveButton.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const form = approveButton.locator('xpath=ancestor::form[1]');
    const action = await form.getAttribute('action');
    if (!action) {
      throw new Error('Form Persetujuan Pemenang tidak memiliki action URL.');
    }
    const expectedActionUrl = new URL(action, approvalUrl).href;
    await captureGuideStep(this.page, {
      instruction: `${actorName} klik Setuju pada Persetujuan Pemenang`,
      target: approveButton,
      expected: 'Persetujuan anggota Pokja tersimpan pada tabel status.',
    });
    const responsePromise = this.page.waitForResponse(
      (candidate) => candidate.request().method() === 'POST'
        && candidate.url() === expectedActionUrl,
      { timeout: 30000 }
    );
    await approveButton.click();
    const confirmation = this.page.locator(
      '#yes-confirm, #confirmation button:visible'
    ).filter({ hasText: /^(?:Ya|Setuju)$/i, }).first();
    if (await confirmation.isVisible({ timeout: 3000 }).catch(() => false)) {
      await confirmation.click();
    }
    const response = await responsePromise;
    assertSuccessfulResponse(
      response,
      `Persetujuan pemenang oleh ${actorName}`
    );
    if (beforeRows && !this.currentWinnerApprovalId) {
      const afterRows = await this.readWinnerApprovalRows(evaluationUrl);
      const newlyApproved = afterRows.filter(row => row.approved && row.approvalId
        && isActorName(row)
        && beforeRows.some(before => before.approvalId === row.approvalId && !before.approved));
      if (newlyApproved.length !== 1) {
        throw new Error('Exactly one server approval ID must change for the authenticated Pokja.');
      }
      this.currentWinnerApprovalId = newlyApproved[0].approvalId;
    }
    let persisted;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      persisted = await this.readWinnerApprovalState(
        evaluationUrl,
        actorName
      );
      if (persisted.approved || persisted.rejected) break;
      await this.page.waitForTimeout(1000);
    }
    if (persisted.rejected) {
      throw new Error(
        `Persetujuan pemenang tercatat ditolak oleh ${actorName}.`
      );
    }
    if (!persisted.approved) {
      throw new Error(
        `Persetujuan pemenang oleh ${actorName} belum tersimpan di server.`
      );
    }
    return {
      ...persisted,
      alreadyApproved: false,
      response: buildHttpMutationEvidence(response),
    };
  }

  async validateWinnerPersisted(
    evaluationUrl,
    providerQuery,
    expectedActors = []
  ) {
    const state = await this.readWinnerState(evaluationUrl, providerQuery);
    if (!state.providerVisible) {
      throw new Error(
        `Pemenang ${providerQuery} tidak ditemukan setelah penetapan.`
      );
    }
    if (!state.winnerCandidateSelected) {
      throw new Error(
        `Kolom P belum menandai ${providerQuery} sebagai pemenang.`
      );
    }
    validateFlow9WinnerState(state, expectedActors);
    return state;
  }

  async validateWinnerAnnouncement(manifest, providerQuery) {
    const announcementUrl = new URL(
      `/spse/evaluasinontender/${manifest.procurementPackageId}/pemenang`,
      this.page.url()
    ).href;
    await this.page.goto(announcementUrl, { waitUntil: 'domcontentloaded', });
    const winnerHeading = this.page.getByText('Nama Pemenang', { exact: true, });
    await winnerHeading.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const winnerTable = winnerHeading.locator('xpath=ancestor::table[1]');
    const cells = winnerTable.locator('td');
    const matches = await cells.evaluateAll((elements, expected) => elements
      .map((cell, index) => ({
        index,
        name: Array.from(cell.childNodes)
          .filter(node => node.nodeType === Node.TEXT_NODE)
          .map(node => node.textContent.trim())
          .find(Boolean)
          || cell.querySelector('a')?.textContent.trim()
          || cell.innerText.split('\n')[0].trim(),
      }))
      .filter(({ name }) => name.toLocaleLowerCase() === expected.toLocaleLowerCase())
      .map(({ index }) => index), providerQuery);
    const providerCell = matches.length === 1
      ? cells.nth(matches[0])
      : winnerTable.getByText(new RegExp(`^\\s*${escapeRegExp(providerQuery)}\\s*$`, 'i'));
    const providerCount = await providerCell.count();
    if (providerCount !== 1) {
      throw new Error(
        `Pemenang exact "${providerQuery}" pada pengumuman harus unik; `
        + `ditemukan ${providerCount}.`
      );
    }
    const winnerRow = providerCell.locator('xpath=ancestor::tr[1]');
    await winnerRow.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await captureGuideStep(this.page, {
      instruction: `Validasi ${providerQuery} tampil pada Pengumuman Pemenang`,
      action: 'Validasi',
      target: winnerRow,
      expected: 'Nama pemenang dan hasil negosiasi dipublikasikan oleh sistem.',
    });
    const rowText = (await winnerRow.innerText())
      .replace(/\s+/g, ' ')
      .trim();
    if (!new RegExp(
      `(?:^|\\s)${escapeRegExp(providerQuery)}(?:$|\\s)`,
      'i'
    ).test(rowText)) {
      throw new Error(
        `Pemenang ${providerQuery} belum tampil pada pengumuman.`
      );
    }
    return {
      announcementUrl,
      winner: providerQuery,
      rowText,
      published: true,
    };
  }
}

instrumentStepEvidence(EvaluationPage, {
  'evaluateAllRequirementsAsPassed': 'Evaluasi persyaratan tersimpan',
  'validatePersistedEvaluation': 'Hasil evaluasi terverifikasi setelah reload',
  'sendVerificationInvitation': 'Undangan pembuktian terkirim',
  'verifyVerificationInvitation': 'Undangan pembuktian terverifikasi',
  'confirmVmsVerification': 'Konfirmasi VMS tersimpan',
  'completeQualificationProof': 'Pembuktian kualifikasi selesai',
  'saveNegotiation': 'Negosiasi tersimpan',
  'validateNegotiationPersisted': 'Harga negosiasi terverifikasi',
  'setWinner': 'Pemenang ditetapkan',
  'approveWinner': 'Persetujuan pemenang tersimpan',
  'validateWinnerPersisted': 'Pemenang terverifikasi',
  'validateWinnerAnnouncement': 'Pengumuman pemenang terverifikasi'
});
