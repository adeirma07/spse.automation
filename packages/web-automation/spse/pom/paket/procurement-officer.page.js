import {
  assertPpIdentity,
  assertPpScheduleStages,
  assertPpStagingUrl,
} from '../../utils/pp-workflow.js';
import path from 'node:path';
import { PokjaApprovalPage } from './pokja-approval.page.js';

const normalize = value => String(value || '').trim().replace(/\s+/g, ' ');

/** Read-only discovery. Mutating PP stages require their own persisted checks. */
export class ProcurementOfficerPage {
  constructor(page, actor) {
    this.page = page;
    this.actor = actor;
  }

  async assertContext() {
    const url = assertPpStagingUrl(this.page.url());
    const identity = this.page.locator(
      'a[href="https://account.eproc.dev/access-management"]'
    );
    if (await identity.count() !== 1) {
      throw new Error('Header identitas PP tidak unik atau tidak tersedia.');
    }
    const actor = assertPpIdentity(await identity.innerText(), this.actor);
    return {
      origin: url.origin,
      pathname: url.pathname,
      actor
    };
  }

  async openAssignedPackage(manifest) {
    await this.assertContext();
    const packageList = this.page.getByRole('link', {
      name: 'DAFTAR PAKET',
      exact: true,
    });
    if (await packageList.isVisible({ timeout: 10000 }).catch(() => false)) {
      await packageList.click();
    }

    const nonTender = this.page.getByRole('link', {
      name: 'Non Tender',
      exact: true,
    });
    if (await nonTender.isVisible({ timeout: 10000 }).catch(() => false)) {
      await nonTender.click();
    }

    const searchBox = this.page.getByRole('searchbox', { name: 'Cari:' });
    await searchBox.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await searchBox.fill(manifest.packageName);
    await searchBox.press('Enter');
    await this.page.waitForTimeout(1500);

    const rows = this.page.locator('table tbody tr')
      .filter({ hasText: manifest.packageName });
    if (await rows.count() !== 1) {
      throw new Error(
        `Paket PP exact harus unik; ditemukan ${await rows.count()} baris.`
      );
    }
    const row = rows.first();
    const rowLinks = await row.locator('a').evaluateAll(links => links.map(link => ({
      label: (link.textContent || '').replace(/\s+/g, ' ').trim(),
      pathname: new URL(link.href).pathname,
    })));
    const procurementHref = rowLinks
      .find(link => /^\/spse\/nontender\/[^/]+$/.test(link.pathname))?.pathname;
    const procurementId = procurementHref
      ?.match(/^\/spse\/nontender\/([^/]+)$/)?.[1];
    if (!procurementId) {
      throw new Error('ID pengadaan PP tidak ditemukan pada baris paket.');
    }
    const createLink = row.getByRole('link', { name: /Buat Non Tender/i });
    const packageLink = await createLink.isVisible().catch(() => false)
      ? createLink
      : row.getByRole('link', {
        name: manifest.packageName,
        exact: true,
      });
    const clickedHref = await packageLink.getAttribute('href');
    await packageLink.click();
    await this.page.waitForLoadState('domcontentloaded');
    await this.assertContext();
    const mainText = normalize(await this.page.locator('#main, main').first().innerText());
    if (!mainText.includes(normalize(manifest.packageName))) {
      throw new Error('Halaman yang dibuka tidak memuat nama paket PP exact.');
    }
    return {
      procurementId,
      clickedHref,
      rowLinks
    };
  }

  async openPackageById(manifest) {
    if (!manifest.procurementPackageId) {
      throw new Error('Manifest belum memiliki procurementPackageId PP.');
    }
    await this.page.goto(
      new URL(`/spse/nontender/${manifest.procurementPackageId}`, this.page.url()).href,
      { waitUntil: 'domcontentloaded' }
    );
    await this.assertContext();
    const mainText = normalize(await this.page.locator('#main, main').first().innerText());
    if (!mainText.includes(normalize(manifest.packageName))) {
      throw new Error('ID pengadaan PP tidak menunjuk ke nama paket manifest.');
    }
  }

  async openDraftConfiguration(manifest) {
    await this.openPackageById(manifest);
    const detailLink = this.page.locator(
      `a[href="/spse/nontender/${manifest.procurementPackageId}/viewdraftpl"]`
    );
    if (await detailLink.count() !== 1) {
      throw new Error('Tautan detail draft Pengadaan Langsung harus unik.');
    }
    await detailLink.click();
    await this.page.waitForLoadState('domcontentloaded');
    return this.inspectPage();
  }

  async openScheduleConfiguration() {
    await this.assertContext();
    const editLink = this.page.locator(
      'a[href^="/spse/jadwalnontender/"][href$="/list"]'
    );
    if (await editLink.count() !== 1) {
      throw new Error('Tautan Edit jadwal paket PP harus tersedia dan unik.');
    }
    await editLink.click();
    await this.page.waitForLoadState('domcontentloaded');
    return this.inspectPage();
  }

  async inspectConfigurationPages(pathnames) {
    const result = {};
    const authenticatedReturnUrl = this.page.url();
    for (const pathname of pathnames) {
      if (!/^\/spse\//.test(pathname)) {
        throw new Error(`Path discovery PP tidak diizinkan: ${pathname}`);
      }
      await this.page.goto(authenticatedReturnUrl, { waitUntil: 'domcontentloaded', });
      await this.assertContext();
      await this.page.goto(new URL(pathname, this.page.url()).href, { waitUntil: 'domcontentloaded', });
      result[pathname] = await this.inspectPage({ allowFragment: true });
    }
    await this.page.goto(authenticatedReturnUrl, { waitUntil: 'domcontentloaded', });
    await this.assertContext();
    return result;
  }

  async configureSchedule(schedule) {
    const scheduleUrl = this.page.url();
    const stageNames = [];
    const expectedValues = [];
    for (let index = 0; index < schedule.length; index += 1) {
      const startInput = this.page.locator(`#mulai${index}`);
      const endInput = this.page.locator(`#akhir${index}`);
      const name = await this.readScheduleStageName(index);
      stageNames.push(name);

      const start = this.formatDateTime(schedule[index].start);
      const end = this.formatDateTime(schedule[index].end);
      await this.setDateTimeValue(startInput, start);
      await this.setDateTimeValue(endInput, end);
      expectedValues.push({
        stageName: name,
        start,
        end
      });
    }
    assertPpScheduleStages(stageNames);

    const saveButton = this.page.getByRole('button', { name: /Simpan$/, });
    await saveButton.click();
    await this.page.getByText(/Data jadwal Non Tender telah tersimpan/i)
      .waitFor({
        state: 'visible',
        timeout: 30000
      });

    await this.page.goto(scheduleUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    const persisted = [];
    for (let index = 0; index < schedule.length; index += 1) {
      persisted.push({
        stageName: await this.readScheduleStageName(index),
        start: await this.page.locator(`#mulai${index}`).inputValue(),
        end: await this.page.locator(`#akhir${index}`).inputValue(),
      });
    }
    if (JSON.stringify(persisted) !== JSON.stringify(expectedValues)) {
      throw new Error('Jadwal PP yang dibaca ulang berbeda dari nilai tersimpan.');
    }
    return {
      timeZone: 'Asia/Jakarta',
      evaluationDate: persisted[2].start.slice(6, 10)
        + `-${persisted[2].start.slice(3, 5)}`
        + `-${persisted[2].start.slice(0, 2)}`,
      stages: persisted,
      persisted: true,
      verifiedAt: new Date().toISOString(),
    };
  }

  async configureDraft(manifest, data) {
    const editUrl = new URL(
      `/spse/nontender/${manifest.procurementPackageId}/edit`,
      this.page.url()
    ).href;
    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();

    const businessQualification = this.page.locator(
      'select[name="kualifikasiId"]'
    );
    await businessQualification.selectOption({ label: data.business.qualification, });
    const entityForm = this.page.locator(
      'select[name="pl.lls_bentuk_usaha"]'
    );
    await entityForm.selectOption({ label: data.business.entityForm });
    const papuanOnly = this.page.locator('#chkOap');
    if (await papuanOnly.isChecked() !== data.business.papuanOnly) {
      await papuanOnly.setChecked(data.business.papuanOnly);
    }

    const shared = new PokjaApprovalPage(this.page);
    await shared.configureQualification(data.qualification);
    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    await shared.configureOfferValidity(data.offer.validityDays);
    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    await shared.configureOfferDocuments(data.offer.document);

    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    const surveyLinkSelector = `a[href="/spse/dokumennontender/${manifest.procurementPackageId}/surveyharga"]`;
    const surveyLink = this.page.locator(surveyLinkSelector);
    if (await surveyLink.count() !== 1) {
      throw new Error('Tautan Survey Harga PP harus tersedia dan unik.');
    }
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
    const surveyFileName = path.basename(data.documents.surveyPrice);
    const storedSurvey = surveyDialog.locator('#files tbody tr')
      .filter({ hasText: surveyFileName, });
    if (!await storedSurvey.isVisible().catch(() => false)) {
      const uploadResponses = [];
      const captureUploadResponse = response => {
        const request = response.request();
        if (request.method() !== 'GET'
          && /uploadSurveyHarga|signedurl|uploadCheckStatus/i.test(response.url())) {
          uploadResponses.push({
            method: request.method(),
            status: response.status(),
            url: response.url(),
          });
        }
      };
      this.page.on('response', captureUploadResponse);
      try {
        // Fragment Survey Harga memasang uploadFlow() melalui delegated click
        // handler. Inisialisasikan dahulu tanpa membuka native file chooser;
        // setInputFiles() berikutnya kemudian memicu change pada plugin aktif.
        await surveyFile.dispatchEvent('click');
        await this.page.waitForFunction(() => {
          const input = document.querySelector('#fileupload');
          const jquery = window.jQuery;
          if (!input || !jquery?.fn?.fileupload) return false;
          const pluginData = jquery(input).data() || {};
          return Boolean(pluginData.blueimpFileupload || pluginData.fileupload);
        }, null, { timeout: 30000 });
        await surveyFile.setInputFiles(data.documents.surveyPrice);
        await storedSurvey.waitFor({
          state: 'visible',
          timeout: 60000
        });
        const failedUpload = uploadResponses.find(response => response.status >= 400);
        if (failedUpload) {
          throw new Error(
            `Upload Survey Harga gagal (${failedUpload.status}): ${failedUpload.url}`
          );
        }
        if (!uploadResponses.some(response => (
          response.status >= 200 && response.status < 300
        ))) {
          throw new Error(
            'Nama Survey Harga muncul tanpa response upload sukses yang dapat diverifikasi.'
          );
        }
      } finally {
        this.page.off('response', captureUploadResponse);
      }
    }

    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    await this.page.locator(surveyLinkSelector).click();
    const persistedSurvey = this.page.locator('.modal:visible #files tbody tr')
      .filter({ hasText: surveyFileName, });
    if (!await persistedSurvey.waitFor({
      state: 'visible',
      timeout: 30000,
    }).then(() => true).catch(() => false)) {
      throw new Error('Survey Harga tidak terbaca setelah halaman draft dimuat ulang.');
    }
    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    const invitationAlreadySent = await this.page.getByText(
      'Sudah Kirim Email',
      { exact: false }
    ).isVisible().catch(() => false);
    if (!invitationAlreadySent) {
      await this.page.goto(
        new URL(
          `/spse/nontender/${manifest.procurementPackageId}/kirimpesan`,
          editUrl
        ).href,
        { waitUntil: 'domcontentloaded' }
      );
      await this.setDateTimeValue(
        this.page.locator('#datetime-start'),
        data.reviewInvitation.start
      );
      await this.setDateTimeValue(
        this.page.locator('#datetime-end'),
        data.reviewInvitation.end
      );
      await this.page.locator('textarea[name="tempat"]')
        .fill(data.reviewInvitation.place);
      await this.page.locator('textarea[name="dibawa"]')
        .fill(data.reviewInvitation.equipment);
      await this.page.locator('textarea[name="hadir"]')
        .fill(data.reviewInvitation.attendees);
      await this.page.locator('#dok').setInputFiles(data.documents.invitation);
      await this.page.getByRole('button', { name: /Kirim Pesan/ }).click();
      await this.page.getByText(/Undangan reviu DPP berhasil terkirim/i)
        .waitFor({
          state: 'visible',
          timeout: 60000
        });
    }

    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    await shared.uploadMinutes(data.documents.reviewMinutes);
    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();
    await shared.selectProvider(data.provider);
    await this.page.goto(editUrl, { waitUntil: 'domcontentloaded' });
    await this.assertContext();

    const text = normalize(await this.page.locator('main').innerText());
    const requiredMarkers = [
      'Semua Jadwal berhasil tersimpan',
      '90 hari',
      'Sudah Kirim Email',
      data.provider.query,
    ];
    const missingMarkers = requiredMarkers.filter(marker => (
      !text.toLowerCase().includes(marker.toLowerCase())
    ));
    if (missingMarkers.length > 0) {
      throw new Error(
        `Konfigurasi draft PP belum lengkap: ${missingMarkers.join(', ')}.`
      );
    }
    return {
      configured: true,
      markers: requiredMarkers,
      verifiedAt: new Date().toISOString(),
    };
  }

  async readScheduleStageName(index) {
    return this.page.locator(`#mulai${index}`)
      .locator('xpath=ancestor::tr[1]').locator('td').nth(1)
      .evaluate(cell => {
        const copy = cell.cloneNode(true);
        copy.querySelectorAll('.badge').forEach(badge => badge.remove());
        return (copy.textContent || '').replace(/\s+/g, ' ').trim();
      });
  }

  formatDateTime(date) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return `${day}-${month}-${year} ${hour}:${minute}`;
  }

  async setDateTimeValue(locator, value) {
    await locator.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await locator.evaluate((element, nextValue) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(element, nextValue);
      for (const type of ['input', 'change', 'blur']) {
        element.dispatchEvent(new Event(type, { bubbles: true }));
      }
    }, value);
    if (await locator.inputValue() !== value) {
      throw new Error(`Field jadwal PP gagal diisi: ${value}.`);
    }
  }

  async inspectPage({ allowFragment = false } = {}) {
    let context;
    if (allowFragment) {
      const url = assertPpStagingUrl(this.page.url());
      context = {
        origin: url.origin,
        pathname: url.pathname,
        actor: {
          ...this.actor,
          verifiedOnAuthenticatedParent: true,
        },
      };
    } else {
      context = await this.assertContext();
    }
    const root = allowFragment ? this.page.locator('body') : this.page.locator('main');
    const schema = await root.evaluate(main => {
      const visible = element => element.getClientRects().length > 0;
      const text = element => (element?.textContent || '').replace(/\s+/g, ' ').trim();
      return {
        tailText: text(main).slice(-1800),
        forms: [...main.querySelectorAll('form')].filter(visible)
          .map(form => ({
            id: form.id,
            method: form.method,
            pathname: (() => {
              try {
                return new URL(form.action).pathname;
              } catch {
                return '';
              }
            })(),
          })),
        fields: [...main.querySelectorAll('input,select,textarea')]
          .filter(element => visible(element) && element.type !== 'hidden')
          .map(element => ({
            tag: element.tagName.toLowerCase(),
            id: element.id,
            name: element.name,
            type: element.type,
            required: element.required,
            disabled: element.disabled,
            readOnly: Boolean(element.readOnly),
            maxLength: element.maxLength ?? null,
            min: element.getAttribute('min'),
            max: element.getAttribute('max'),
            accept: element.getAttribute('accept'),
            label: [...(element.labels || [])].map(text).join(' '),
            options: element.tagName === 'SELECT'
              ? [...element.options].map(option => ({
                label: text(option),
                value: option.value,
                selected: option.selected,
              }))
              : undefined,
            // Never include input values, provider identifiers, or file content.
          })),
        rowLabels: [...main.querySelectorAll('th')].filter(visible).map(text),
        buttons: [...main.querySelectorAll('button')].filter(visible)
          .map(element => ({
            label: text(element),
            disabled: element.disabled
          })),
        links: [...main.querySelectorAll('a')].filter(visible)
          .map(element => ({
            label: text(element),
            pathname: (() => {
              try {
                return new URL(element.href).pathname;
              } catch {
                return '';
              }
            })(),
          })),
      };
    });
    // Detect a redirect/role change during the read; do not label it valid.
    if (!allowFragment) {
      const after = await this.assertContext();
      if (after.pathname !== context.pathname) {
        throw new Error('Halaman PP berubah selama discovery.');
      }
    }
    return {
      ...context,
      schema,
      readOnly: true,
      observedAt: new Date().toISOString()
    };
  }
}
