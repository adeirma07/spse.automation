import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import {
  assertFinalContractStatus,
  assertSigningSurfacesAvailable,
  isSemanticSigningAction,
  normalizeSigningText,
} from '../../utils/contract-signing.js';

const actionSelector = [
  'button',
  'a[href]',
  'input[type="button"]',
  'input[type="submit"]',
].join(',');

function safePageUrl(value) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return String(value || '-').split('?')[0];
  }
}

async function readControlLabel(control) {
  return normalizeSigningText(await control.evaluate((element) => (
    element.getAttribute('aria-label')
    || element.getAttribute('title')
    || element.value
    || element.innerText
    || element.textContent
    || ''
  )));
}

async function isControlDisabled(control) {
  return control.evaluate((element) => (
    element.hasAttribute('disabled')
    || element.getAttribute('aria-disabled') === 'true'
    || element.classList.contains('disabled')
  ));
}

export class ContractSigningPage {
  constructor(page) {
    this.page = page;
  }

  async openSigningStage(packageId) {
    if (typeof packageId !== 'string' || !packageId.trim()) {
      throw new Error('ID paket wajib tersedia untuk membuka tanda tangan kontrak.');
    }
    if (new URL(this.page.url()).pathname.startsWith('/spse/surat-perjanjian-pl/')) {
      await this.page.reload({ waitUntil: 'domcontentloaded' });
      await this.page.locator('#formPerjanjian').waitFor({
        state: 'visible',
        timeout: 30000
      });
      return this.page.url();
    }
    const stageLink = this.page.getByRole('link', {
      name: 'Penandatanganan Kontrak',
      exact: true,
    }).first();
    if (await stageLink.isVisible({ timeout: 3000 }).catch(() => false)) {
      await stageLink.click();
    } else {
      await this.page.goto(new URL(
        `/spse/nontender/${packageId.trim()}/jadwal`,
        this.page.url()
      ).href, { waitUntil: 'domcontentloaded' });
    }
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    return this.page.url();
  }

  async listVisibleControls() {
    const controls = this.page.locator(actionSelector);
    const visibleControls = [];
    for (let index = 0; index < await controls.count(); index += 1) {
      const control = controls.nth(index);
      if (!await control.isVisible().catch(() => false)) continue;
      const label = await readControlLabel(control);
      if (!label) continue;
      visibleControls.push({
        control,
        label,
        disabled: await isControlDisabled(control),
      });
    }
    return visibleControls;
  }

  async discoverSigningSurface(actor) {
    let visibleControls = await this.listVisibleControls();
    const inspectedUrls = [safePageUrl(this.page.url())];
    if (!visibleControls.some(({ label }) => isSemanticSigningAction(label))) {
      const contractsLink = this.page.getByRole('link', {
        name: 'e-Kontrak',
        exact: true
      });
      if (await contractsLink.count() === 1 && await contractsLink.isVisible()) {
        const href = await contractsLink.getAttribute('href');
        const destination = new URL(href, this.page.url());
        if (destination.origin !== new URL(this.page.url()).origin
          || destination.pathname !== '/spse/sppbj-pl/listsppbjpl') {
          throw new Error('Tautan e-Kontrak tidak mengarah ke daftar kontrak SPSE yang diharapkan.');
        }
        await contractsLink.click();
        await this.page.waitForLoadState('domcontentloaded');
        await this.page.locator('main table').first().waitFor({
          state: 'visible',
          timeout: 30000
        });
        visibleControls = await this.listVisibleControls();
        inspectedUrls.push(safePageUrl(this.page.url()));
      }
    }
    const semanticControls = visibleControls
      .filter(({ label }) => isSemanticSigningAction(label))
      .map(({ label, disabled }) => ({
        label,
        disabled,
      }));
    return {
      actor,
      inspectedUrls,
      url: safePageUrl(this.page.url()),
      semanticControls,
      visibleActionLabels: visibleControls
        .map(({ label }) => label)
        .slice(0, 40),
    };
  }

  async findActiveSigningControl(actor) {
    const visibleControls = await this.listVisibleControls();
    const activeControl = visibleControls.find(({ label, disabled }) => (
      !disabled && isSemanticSigningAction(label)
    ));
    if (!activeControl) {
      const discovery = await this.discoverSigningSurface(actor);
      assertSigningSurfacesAvailable([discovery]);
    }
    return activeControl;
  }

  async clickConfirmationIfVisible() {
    const dialog = this.page.locator(
      '[role="dialog"]:visible, .modal:visible, .swal2-container:visible'
    ).last();
    if (!await dialog.isVisible({ timeout: 2000 }).catch(() => false)) {
      return null;
    }
    const confirmButton = dialog.getByRole('button', { name: /^(?:Ya|Setuju|Konfirmasi|Tanda Tangan|TTD|Lanjut)$/i, }).or(dialog.locator(
      'button:visible, input[type="submit"]:visible'
    ).filter({ hasText: /^(?:Ya|Setuju|Konfirmasi|Tanda Tangan|TTD|Lanjut)$/i, })).first();
    if (!await confirmButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      return null;
    }
    const label = await readControlLabel(confirmButton);
    await confirmButton.click();
    return label;
  }

  async sign(actor) {
    const signingControl = await this.findActiveSigningControl(actor);
    const beforeUrl = this.page.url();
    await captureGuideStep(this.page, {
      instruction: `${actor} klik ${signingControl.label}`,
      target: signingControl.control,
      expected: `${actor} berhasil mengirim persetujuan tanda tangan digital.`,
    });

    const mutatingResponsePromise = this.page.waitForResponse((response) => (
      ['POST', 'PUT', 'PATCH'].includes(response.request().method())
      && response.url().startsWith(new URL(beforeUrl).origin)
    ), { timeout: 30000 }).catch(() => null);
    const pagesBefore = new Set(this.page.context().pages());
    await signingControl.control.click();
    const confirmationLabel = await this.clickConfirmationIfVisible();
    const response = await mutatingResponsePromise;
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.page.waitForTimeout(1500);

    const popup = this.page.context().pages().find(
      (candidate) => !pagesBefore.has(candidate)
    );
    const destinationPage = popup || this.page;
    await destinationPage.waitForLoadState('domcontentloaded')
      .catch(() => null);
    const destinationUrl = destinationPage.url();
    const responseAccepted = response
      && response.status() >= 200
      && response.status() < 400;
    const navigationAccepted = safePageUrl(destinationUrl)
      !== safePageUrl(beforeUrl);

    if (response && !responseAccepted) {
      throw new Error(
        `${actor} gagal mengirim tanda tangan: response HTTP `
        + `${response.status()} pada ${safePageUrl(response.url())}.`
      );
    }
    if (!responseAccepted && !navigationAccepted) {
      throw new Error(
        `${actor} mengklik kontrol tanda tangan, tetapi tidak ada response `
        + 'mutasi atau navigasi yang membuktikan aksi diterima server.'
      );
    }

    const originalOrigin = new URL(beforeUrl).origin;
    let destinationOrigin = originalOrigin;
    try {
      destinationOrigin = new URL(destinationUrl).origin;
    } catch {
      // URL browser yang belum selesai dimuat akan gagal pada validasi final.
    }
    if (destinationOrigin !== originalOrigin
      && !destinationPage.isClosed()) {
      await destinationPage.waitForEvent('close', { timeout: 15000 })
        .catch(() => null);
      if (!destinationPage.isClosed()) {
        const error = new Error(
          `${actor} diarahkan ke layanan tanda tangan eksternal `
          + `${safePageUrl(destinationUrl)}, tetapi proses belum kembali `
          + 'ke SPSE. Selesaikan autentikasi/OTP pada layanan tanda tangan.'
        );
        error.name = 'ExternalContractSigningRequiredError';
        throw error;
      }
    }

    return {
      actor,
      actionLabel: signingControl.label,
      confirmationLabel,
      sourceUrl: safePageUrl(beforeUrl),
      destinationUrl: safePageUrl(destinationUrl),
      submitStatus: response?.status() || null,
      submitUrl: response ? safePageUrl(response.url()) : null,
      accepted: true,
    };
  }

  async readStatusCandidates() {
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    const statusElements = this.page.locator([
      '[role="status"]',
      '[data-status]',
      '[data-testid*="status" i]',
      '.status',
      '.contract-status',
      '.package-status',
      '.transaction-status',
    ].join(','));
    const texts = await statusElements.allTextContents();
    return [...new Set(texts.map(normalizeSigningText).filter((text) => (
      text.length > 0
      && text.length <= 160
      && /signed|selesai|ditandatangani|penandatanganan/i.test(text)
    )))].slice(0, 40);
  }

  validateFinalStatus({ statusCandidates, packageRowText, }) {
    return assertFinalContractStatus({
      url: safePageUrl(this.page.url()),
      statusCandidates,
      packageRowText,
    });
  }
}

instrumentStepEvidence(ContractSigningPage, { 'sign': 'Aksi tanda tangan kontrak selesai' });
