import { completePreproductionCredentials } from '../../utils/preproduction-credentials.js';
import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { restoreConfiguredActorSession } from '../../utils/actor-session.js';
import { joinConfiguredTrainingSession } from '../../utils/login-training-session.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { usesMasukLoginEntry } from '../../utils/ui-mode.js';

function safePageUrl(page) {
  try {
    const url = new URL(page.url());
    return `${url.origin}${url.pathname}`;
  } catch {
    return '[URL tidak terbaca]';
  }
}

export function isSsoConnectionFailure(text) {
  return /Duh, Halaman Ini Tidak Dapat Dimuat|kendala koneksi dengan server|Jalur Komunikasi Kami Sedang Bermasalah/i.test(text || '');
}

async function assertSsoConnection(page) {
  let bodyText = await page.locator('body').innerText().catch(() => '');
  for (let attempt = 1; attempt <= 3 && isSsoConnectionFailure(bodyText); attempt += 1) {
    await page.waitForTimeout(2000 * attempt);
    await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => null);
    bodyText = await page.locator('body').innerText().catch(() => '');
  }
  if (isSsoConnectionFailure(bodyText)) {
    throw new Error('SSO SPSE sedang mengalami kendala koneksi setelah autentikasi; proses dihentikan sebelum aksi Tender.');
  }
}

export class PokjaLoginPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
  }

  get actorLabel() {
    return 'Pokja';
  }

  async login({ username, password }, baseUrl, loginAttempt = 1, options = {}) {
    if (!username || !password) {
      throw new Error('Kredensial Pokja belum dikonfigurasi.');
    }
    const restored = await restoreConfiguredActorSession(this.page, username, baseUrl);
    const manualTenderSession = Boolean(process.env.SPSE_TENDER_AUTH_STATE?.trim());
    const landing = restored || manualTenderSession
      ? new URL(this.actorLabel === 'Penyedia' ? '/spse/home' : '/spse/paket', baseUrl).href
      : baseUrl;
    await this.gotoWithRetry(landing);
    const landingText = await this.page.locator('body').innerText().catch(() => '');
    if (isSsoConnectionFailure(landingText)) {
      throw new Error('Layanan SSO SPSE sedang mengalami gangguan koneksi; login dihentikan sebelum memilih akun.');
    }
    const currentOrigin = new URL(this.page.url()).origin;
    const targetOrigin = new URL(baseUrl).origin;
    if (this.actorLabel === 'Pokja' && currentOrigin === targetOrigin && typeof this.page.getByText === 'function') {
      const pokjaDashboard = this.page.getByText(/Beranda Pokja Pemilihan/i).first();
      if (await pokjaDashboard.isVisible({ timeout: 1500 }).catch(() => false)) {
        await this.page.goto(new URL('/spse/paket', baseUrl).href, { waitUntil: 'domcontentloaded' });
      }
    }
    if (await this.isAuthenticated(this.page, 3000)) {
      await joinConfiguredTrainingSession(this.page, baseUrl);
      return this.page;
    }
    // The main-host /spse/login route can redirect a new actor straight to
    // the Security Key interstitial before the ordinary login button renders.
    await this.bypassSecurityKey(this.page);
    if (await this.isAuthenticated(this.page, 3000)) {
      await joinConfiguredTrainingSession(this.page, baseUrl);
      return this.page;
    }

    const loginLink = usesMasukLoginEntry()
      ? this.page.getByRole('button', {
        name: 'Masuk',
        exact: true
      })
        .or(this.page.getByRole('link', {
          name: 'Masuk',
          exact: true
        })).first()
      : this.page.locator('a:has-text("LOGIN"), button:has-text("LOGIN")').first();
    const currentUrl = new URL(this.page.url());
    const redirectedToCredentials = /\/u\/login(?:\/|$)/.test(currentUrl.pathname)
      || currentUrl.hostname === 'account.eproc.dev'
      || (process.env.ENV === 'PREPRODUCTION'
        && currentUrl.hostname === 'login-akun-uat.eproc.dev');
    if (!redirectedToCredentials) await loginLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (!redirectedToCredentials && await loginLink.isVisible({ timeout: 10000 }).catch(() => false)) {
      await captureGuideStep(this.page, {
        instruction: `Klik LOGIN untuk masuk sebagai ${this.actorLabel}`,
        target: loginLink,
        expected: 'Halaman autentikasi ditampilkan.'
      });
      await loginLink.click();
    }

    await this.completeCredentials(username, password);
    await this.bypassSecurityKey(this.page);
    await assertSsoConnection(this.page);

    let activePage = await this.selectSpseAccessIfNeeded(this.page);
    await assertSsoConnection(activePage);
    const accessDenied = activePage.getByRole('heading', { name: /Akses Anda Ditolak/i });
    if (await accessDenied.isVisible({ timeout: 5000 }).catch(() => false)) {
      await activePage.getByRole('button', {
        name: 'Masuk',
        exact: true
      }).click();
      await activePage.waitForLoadState('domcontentloaded').catch(() => null);
      this.page = activePage;

      const retryLoginLink = activePage.locator(
        'a:has-text("LOGIN"), button:has-text("LOGIN")'
      ).first();
      if (await retryLoginLink.isVisible({ timeout: 10000 }).catch(() => false)) {
        await retryLoginLink.click();
        await activePage.waitForLoadState('domcontentloaded').catch(() => null);
      }

      await this.completeCredentials(username, password);
      await this.bypassSecurityKey(activePage);
      activePage = await this.selectSpseAccessIfNeeded(activePage);
    }
    await this.bypassSecurityKey(activePage);
    await assertSsoConnection(activePage);
    try {
      await this.selectPokjaRole(activePage, baseUrl, options);
    } catch (error) {
      const pageText = await activePage.locator('body').innerText()
        .catch(() => '');
      const transientGateway = /400\s+Bad\s+Request|Pomerium/i.test(pageText)
        || /ERR_NETWORK_CHANGED|ERR_CONNECTION_RESET|ERR_TIMED_OUT/i.test(
          error.message
        );
      if (transientGateway && loginAttempt < 5) {
        await activePage.waitForTimeout(1500 * loginAttempt);
        const retryPage = await new this.constructor(activePage).login(
          {
            username,
            password,
            ...(this.actorLabel === 'Penyedia' && this.providerDisplayName
              ? { displayName: this.providerDisplayName } : {}),
          },
          baseUrl,
          loginAttempt + 1,
          options
        );
        this.page = retryPage;
        return retryPage;
      }
      throw error;
    }

    let authenticated = false;
    const landingPath = this.actorLabel === 'Penyedia'
      ? '/spse/home' : (process.env.SPSE_TENDER_LOGIN_VERIFICATION_PATH || '/spse/paket');
    if (!/^\/spse\/(?:paket|lelang\/[A-Za-z0-9]+\/edit|evaluasi\/[A-Za-z0-9]+)$/.test(landingPath)
      && this.actorLabel === 'Pokja') throw new Error('Jalur verifikasi login Pokja tidak valid.');
    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        const curUrl = new URL(activePage.url());
        if (curUrl.origin === targetOrigin && curUrl.pathname !== landingPath) {
          await activePage.goto(new URL(landingPath, baseUrl).href, { waitUntil: 'domcontentloaded' }).catch(() => null);
        }
      } catch {
        // Authentication may still be redirecting; verify the actor below.
      }
      if (await this.isAuthenticated(activePage, 3000)) {
        authenticated = true;
        break;
      }
      await this.bypassSecurityKey(activePage);
      await activePage.waitForTimeout(1500);
    }

    if (!authenticated) {
      const activeUrl = new URL(activePage.url());
      const strandedInAccount = activeUrl.hostname === 'account.eproc.dev';
      const stalledSsoCallback = /auth-pomerium/i.test(activeUrl.hostname)
        && /\/oauth2\/callback\/?$/.test(activeUrl.pathname);
      if ((strandedInAccount || stalledSsoCallback) && loginAttempt < 5) {
        await activePage.waitForTimeout(1500);
        const retryPage = await new this.constructor(activePage).login(
          {
            username,
            password,
            ...(this.actorLabel === 'Penyedia' && this.providerDisplayName
              ? { displayName: this.providerDisplayName } : {}),
          },
          baseUrl,
          loginAttempt + 1,
          options
        );
        this.page = retryPage;
        return retryPage;
      }
      throw new Error(
        `Login ${this.actorLabel} gagal. URL terakhir: ${safePageUrl(activePage)}`
      );
    }
    this.page = activePage;
    await joinConfiguredTrainingSession(activePage, baseUrl);
    return activePage;
  }

  async gotoWithRetry(url, attempts = 3) {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await this.page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: 60000
        });
        return;
      } catch (error) {
        lastError = error;
        if (attempt === attempts) break;
        await this.page.waitForTimeout(1000 * attempt);
      }
    }
    throw lastError;
  }

  async completeCredentials(username, password) {
    if (await completePreproductionCredentials(this.page, username, password)) return;
    const emailInput = this.page.getByRole(
      'textbox',
      { name: 'Alamat email' }
    ).or(this.page.locator(
      'input[type="email"]:visible, input[name="email"]:visible, '
      + 'input[name="username"]:visible, input[name*="email" i]:visible'
    )).first();
    if (!await emailInput.waitFor({
      state: 'visible',
      timeout: 30000
    }).then(() => true).catch(() => false)) {
      return;
    }
    await captureGuideStep(this.page, {
      instruction: 'Isi Alamat email anggota Pokja',
      action: 'Isi',
      target: emailInput,
      expected: 'Email siap diproses.'
    });
    await emailInput.fill(username);
    await this.page.getByRole('button', {
      name: 'Lanjut',
      exact: true
    }).click({ noWaitAfter: true });

    const passwordInput = this.page.getByRole(
      'textbox',
      { name: 'Sandi' }
    ).or(this.page.locator('input[name="password"], input[type="password"]')).first();
    await passwordInput.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Isi Sandi anggota Pokja',
      action: 'Isi',
      target: passwordInput,
      expected: 'Sandi tersimpan secara tersensor.'
    });
    await passwordInput.fill(password);
    await this.page.getByRole('button', {
      name: 'Lanjut',
      exact: true
    }).click({ noWaitAfter: true });
    await this.page.waitForTimeout(2000);
  }

  async bypassSecurityKey(page) {
    const bypassButton = page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i, }).or(page.getByRole('link', { name: /Lanjutkan tanpa Security Key/i, })).first();
    const roleButton = page.locator('button[id^="login-pesona-"]').first();
    const spseNavigation = page.getByRole('link', { name: /DAFTAR PAKET|PAKET BARU/i, }).first();
    const credentialsPrompt = page.locator(
      'input[type="email"]:visible, input[name="email"]:visible, input[name="username"]:visible, input[type="password"]:visible'
    ).first();
    const connectionFailure = page.getByText(/Duh, Halaman Ini Tidak Dapat Dimuat|kendala koneksi dengan server/i).first();
    const destination = await Promise.race([
      connectionFailure.waitFor({
        state: 'visible',
        timeout: 45000,
      })
        .then(() => 'connection-error'),
      bypassButton.waitFor({
        state: 'visible',
        timeout: 45000,
      })
        .then(() => 'security-key'),
      roleButton.waitFor({
        state: 'visible',
        timeout: 45000,
      })
        .then(() => 'role'),
      spseNavigation.waitFor({
        state: 'visible',
        timeout: 45000,
      })
        .then(() => 'spse'),
      credentialsPrompt.waitFor({
        state: 'visible',
        timeout: 45000,
      })
        .then(() => 'credentials'),
    ]).catch(() => null);

    if (destination === 'connection-error') return false;
    if (destination !== 'security-key') return false;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!await bypassButton.isVisible({ timeout: 5000 }).catch(() => false)) {
        return true;
      }
      await page.waitForTimeout(1500);
      await captureGuideStep(page, {
        instruction: 'Klik Lanjutkan tanpa Security Key',
        target: bypassButton,
        expected: `Proses login ${this.actorLabel} berlanjut.`
      });
      const nextDestination = Promise.race([
        roleButton.waitFor({
          state: 'visible',
          timeout: 30000,
        }),
        spseNavigation.waitFor({
          state: 'visible',
          timeout: 30000,
        }),
        bypassButton.waitFor({
          state: 'hidden',
          timeout: 30000,
        }),
      ]).catch(() => null);
      await bypassButton.click({ noWaitAfter: true });
      await nextDestination;
    }
    return !await bypassButton.isVisible({ timeout: 2000 }).catch(() => false);
  }

  async selectSpseAccessIfNeeded(page) {
    if (await page.locator('button[id^="login-pesona-"]').first().isVisible({ timeout: 1500 }).catch(() => false)) {
      return page;
    }
    const accessLink = page.getByRole('link', {
      name: 'Manajemen Akses',
      exact: true
    });
    if (!await accessLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      return page;
    }

    await accessLink.click();
    const spseRow = page.getByRole('row', { name: /SPSE Staging.*Pilih/i });
    await spseRow.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await spseRow.locator('#select-application-btn').click();

    const nextButton = page.getByRole('button', {
      name: 'Selanjutnya',
      exact: true
    });
    const popupPromise = page.waitForEvent('popup', { timeout: 15000 }).catch(() => null);
    await nextButton.click();
    const popup = await popupPromise;
    if (!popup) {
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      return page;
    }
    await popup.waitForLoadState('domcontentloaded').catch(() => null);
    return popup;
  }

  async selectPokjaRole(page, baseUrl, options = {}) {
    // The Security Key interstitial can appear after the access-selection
    // redirect has already completed, so check once more before finding roles.
    await this.bypassSecurityKey(page);
    await page.waitForTimeout(1200);
    if (await this.isAuthenticated(page, 3000)) {
      return;
    }

    // SSO may return an already-authenticated Pokja dashboard at the legacy
    // root route. Restore the expected SPSE landing page before looking for a
    // role chooser; the caller still verifies the exact organization/profile.
    const packageNavigation = page.getByRole('link', { name: /DAFTAR PAKET|PAKET BARU/i }).first();
    const pokjaDashboard = page.getByText(/Beranda Pokja Pemilihan/i).first();
    if (await packageNavigation.isVisible({ timeout: 2000 }).catch(() => false)
      && await pokjaDashboard.isVisible({ timeout: 2000 }).catch(() => false)) {
      await page.goto(new URL('/spse/paket', baseUrl).href, { waitUntil: 'domcontentloaded' });
      if (await this.isAuthenticated(page, 3000)) return;
    }

    const roleButtons = page.locator('button[id^="login-pesona-"]');
    if (!await roleButtons.first().isVisible({ timeout: 5000 }).catch(() => false)) {
      const bodyText = await page.locator('body').innerText().catch(() => '');
      if (isSsoConnectionFailure(bodyText)) {
        await page.waitForTimeout(2000);
        await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => null);
      }
    }
    await roleButtons.first().waitFor({
      state: 'visible',
      timeout: 30000,
    }).catch(() => null);
    const requestedOrganization = options.organization?.trim() || process.env.SPSE_POKJA_ORGANIZATION?.trim() || '';
    const organization = requestedOrganization || 'KOTA CIREBON';
    const workUnit = options.workUnit?.trim() || process.env.SPSE_POKJA_WORK_UNIT?.trim() || process.env.SPSE_PPK_WORK_UNIT?.trim() || '';
    const findDesiredRole = () => roleButtons.evaluateAll((buttons, criteria) => {
      const org = criteria.organization.toLowerCase();
      const unit = criteria.workUnit.toLowerCase();
      const rows = buttons.map(button => ({
        id: button.id,
        context: (button.closest('tr')?.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase(),
      })).filter(row => row.context.includes('anggota pokja pemilihan') && row.context.includes(org));
      if (unit) {
        const unitMatch = rows.find(row => row.context.includes(unit));
        if (unitMatch) return {
          id: unitMatch.id,
          unitMatched: true
        };
      }
      return rows[0] ? {
        id: rows[0].id,
        unitMatched: !unit
      } : null;
    }, {
      organization,
      workUnit
    }).catch(() => null);

    let match = await findDesiredRole();
    if (!match || !match.unitMatched) {
      await page.waitForTimeout(1500);
      match = (await findDesiredRole()) || match;
    }
    const desiredRoleId = match?.id || null;

    if (desiredRoleId) {
      await captureGuideStep(page, {
        instruction: `Pilih role Anggota Pokja Pemilihan ${organization}`,
        action: 'Pilih',
        target: page.locator(`#${desiredRoleId}`),
        expected: 'Dashboard Pokja terbuka.'
      });
      // Role selection can initiate a slow SSO navigation. Do not let
      // Playwright's implicit navigation wait time out after the click lands.
      await page.locator(`#${desiredRoleId}`).click({ noWaitAfter: true });
    } else {
      if (requestedOrganization) {
        const availableRows = await roleButtons.evaluateAll(buttons => buttons.map(button => (
          `${button.id}: ${(button.closest('tr')?.innerText || '').replace(/\s+/g, ' ').trim()}`
        ))).catch(() => []);
        throw new Error(
          `Role Anggota Pokja Pemilihan untuk ${organization}`
          + `${workUnit ? ` / ${workUnit}` : ''} tidak ditemukan. Kandidat: [${availableRows.join(' | ')}]`
        );
      }
      const fallback = page.locator(
        '#login-pesona-6-btn, #login-pesona-7-btn'
      ).first();
      if (!await fallback.isVisible({ timeout: 20000 }).catch(() => false)) {
        const pageText = (await page.locator('body').innerText())
          .replace(/\s+/g, ' ').trim().slice(0, 500);
        throw new Error(
          `Pilihan role Pokja tidak tersedia. URL: ${safePageUrl(page)}. `
          + `Halaman: ${pageText}`
        );
      }
      await fallback.click({ noWaitAfter: true });
    }
    // Let the role-selection SSO callback finish before navigating again.
    // Navigating to /spse/paket immediately can interrupt session creation.
    await page.waitForURL(url => url.origin === new URL(baseUrl).origin
      && !/\/login(?:\/|$)/.test(url.pathname), {
      timeout: 90000,
      waitUntil: 'domcontentloaded',
    });
    await page.getByText(/Beranda Pokja Pemilihan/i).first()
      .or(page.getByRole('link', { name: /DAFTAR PAKET/i }).first())
      .or(page.getByRole('heading', {
        name: 'Daftar Paket Tender',
        exact: true
      }))
      .first().waitFor({
        state: 'visible',
        timeout: 60000
      });
  }

  async isAuthenticated(page, timeout = 30000) {
    const targetPage = page || this.page;
    try {
      const currentUrl = new URL(targetPage.url());
      if (!currentUrl.pathname.includes('/spse/paket')
        && currentUrl.pathname !== process.env.SPSE_TENDER_LOGIN_VERIFICATION_PATH) {
        return false;
      }
    } catch {
      return false;
    }
    const navigation = targetPage.getByRole('link', { name: /DAFTAR PAKET/i }).first();
    try {
      await navigation.waitFor({
        state: 'visible',
        timeout: Math.min(timeout, 15000),
      });
      const profile = [
        ...await targetPage.locator('header, [role="banner"], a[href*="access-management"]').allInnerTexts(),
        ...await targetPage.locator('header [title], [role="banner"] [title]')
          .evaluateAll(elements => elements.map(element => element.title))
      ].join(' ');
      return /POKJA/i.test(profile);
    } catch {
      return false;
    }
  }
}

instrumentStepEvidence(PokjaLoginPage, { 'login': 'Login aktor Pokja atau Penyedia terverifikasi' });
