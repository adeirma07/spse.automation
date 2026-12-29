import { completePreproductionCredentials } from '../../utils/preproduction-credentials.js';
import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { restoreConfiguredActorSession } from '../../utils/actor-session.js';
import { joinConfiguredTrainingSession } from '../../utils/login-training-session.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { usesMasukLoginEntry } from '../../utils/ui-mode.js';

export class UkpbjLoginPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    this.emailInput = page.getByRole('textbox', { name: 'Alamat email' }).or(
      page.locator('input[name="email"], input[type="email"], input[name="username"]')
    ).first();
    this.passwordInput = page.getByRole('textbox', { name: 'Sandi' }).or(
      page.locator('input[name="password"], input[type="password"]')
    ).first();
    this.continueButton = page.getByRole('button', {
      name: 'Lanjut',
      exact: true
    }).or(page.locator('button[type="submit"], button#login-btn')).first();
    this.bypassSecurityKeyButton = page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i, });
  }

  async login(email, password, baseUrl) {
    if (!email || !password) {
      throw new Error(
        'SPSE_UKPBJ_USERNAME dan SPSE_UKPBJ_PASSWORD wajib dikonfigurasi.'
      );
    }
    const restoredSession = await restoreConfiguredActorSession(this.page, email, baseUrl);
    const landingUrl = restoredSession ? new URL('/spse/paketnontender', baseUrl).href : baseUrl;
    await this.page.goto(landingUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    });

    if (await this.isAuthenticated(3000)) {
      await joinConfiguredTrainingSession(this.page, baseUrl);
      return;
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
    const redirectedToCredentials = /\/u\/login(?:\/|$)/.test(new URL(this.page.url()).pathname);
    if (!redirectedToCredentials) await loginLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (!redirectedToCredentials && await loginLink.isVisible({ timeout: 10000 }).catch(() => false)) {
      await captureGuideStep(this.page, {
        instruction: 'Klik LOGIN untuk masuk sebagai Kepala UKPBJ',
        target: loginLink,
        expected: 'Halaman autentikasi INAPROC terbuka.'
      });
      await loginLink.click();
    }

    if (!await completePreproductionCredentials(this.page, email, password) && await this.emailInput.waitFor({
      state: 'visible',
      timeout: 15000
    })
      .then(() => true).catch(() => false)) {
      await captureGuideStep(this.page, {
        instruction: 'Isi Alamat email akun Kepala UKPBJ',
        action: 'Isi',
        target: this.emailInput,
        expected: 'Email siap diproses.'
      });
      await this.emailInput.fill(email);
      await captureGuideStep(this.page, {
        instruction: 'Klik Lanjut setelah email Kepala UKPBJ',
        target: this.continueButton,
        expected: 'Form Sandi ditampilkan.'
      });
      await this.continueButton.click();
      await this.passwordInput.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await captureGuideStep(this.page, {
        instruction: 'Isi Sandi Kepala UKPBJ',
        action: 'Isi',
        target: this.passwordInput,
        expected: 'Sandi tersimpan secara tersensor.'
      });
      await this.passwordInput.fill(password);
      await this.continueButton.click();
      await this.page.waitForTimeout(1500);
    }

    // Bypass Security Key (hingga 8 kali pengecekan bertahap)
    let sessionReady = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      if (await this.isAuthenticated(1000)) {
        sessionReady = true;
        break;
      }
      const bypassBtn = this.page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i });
      const personaBtn = this.page.locator('button[id^="login-pesona-"]');
      const target = bypassBtn.or(personaBtn).first();
      let visible = await target.isVisible({ timeout: 4000 }).catch(() => false);
      if (!visible) {
        const bodyText = await this.page.locator('body').innerText().catch(() => '');
        if (/Please wait/i.test(bodyText)) {
          await this.page.waitForTimeout(3000);
          visible = await target.isVisible({ timeout: 4000 }).catch(() => false);
          if (!visible && /Please wait/i.test(await this.page.locator('body').innerText().catch(() => ''))) {
            await this.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => null);
          }
        }
      }
      if (!visible) {
        // Credentials may establish the session directly, without showing a
        // Security Key/persona step. Recheck the authenticated shell before
        // waiting for a control that will never appear.
        if (await this.isAuthenticated(5000)) {
          sessionReady = true;
          break;
        }
        continue;
      }
      if (!await bypassBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
        if (await this.page.locator('button[id^="login-pesona-"]').first().isVisible({ timeout: 2000 }).catch(() => false)) {
          break;
        }
        continue;
      }
      await captureGuideStep(this.page, {
        instruction: 'Klik Lanjutkan tanpa Security Key',
        target: bypassBtn,
        expected: 'Halaman pemilihan role ditampilkan.'
      });
      await bypassBtn.click({
        force: true,
        noWaitAfter: true
      });
      await this.page.waitForTimeout(1500);
      if (await this.page.locator('button[id^="login-pesona-"]').first().isVisible({ timeout: 2000 }).catch(() => false)) {
        break;
      }
    }

    if (sessionReady) {
      await joinConfiguredTrainingSession(this.page, baseUrl);
      return;
    }

    const organization = process.env.SPSE_UKPBJ_ORGANIZATION?.trim()
      || 'KOTA CIREBON';
    const roleRows = this.page.getByRole('row')
      .filter({ hasText: /Kepala UKPBJ/i });
    await roleRows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });

    const preferredRoleButton = roleRows
      .filter({ hasText: organization })
      .getByRole('button', {
        name: 'Masuk',
        exact: true
      });
    if (await preferredRoleButton.isVisible({ timeout: 3000, })
      .catch(() => false)) {
      await captureGuideStep(this.page, {
        instruction: `Pilih role Kepala UKPBJ ${organization}`,
        action: 'Pilih',
        target: preferredRoleButton,
        expected: 'Dashboard Kepala UKPBJ terbuka.'
      });
      await preferredRoleButton.click();
    } else {
      if (process.env.SPSE_UKPBJ_ORGANIZATION?.trim()) {
        throw new Error(`Role Kepala UKPBJ untuk ${organization} tidak ditemukan.`);
      }
      const roleCount = await roleRows.count();
      if (roleCount !== 1) {
        throw new Error(
          `Role Kepala UKPBJ untuk organisasi "${organization}" tidak `
          + `ditemukan; tersedia ${roleCount} kandidat. Atur `
          + 'SPSE_UKPBJ_ORGANIZATION secara eksplisit.'
        );
      }
      const roleButton = roleRows.first().getByRole('button', {
        name: 'Masuk',
        exact: true
      });
      await roleButton.click();
    }

    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    let authenticated = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      if (new URL(this.page.url()).pathname === '/spse/home') {
        const packageUrl = new URL('/spse/paket', baseUrl).href;
        const packageOrigin = new URL(packageUrl).origin;
        try {
          await this.page.goto(packageUrl, { waitUntil: 'domcontentloaded' });
        } catch (error) {
          // SSO/client redirect can abort or supersede goto to the identical
          // package list while in flight. Accept only when navigation lands
          // on the same-origin package list.
          const isSameTargetCollision = error.message.includes(`interrupted by another navigation to "${packageUrl}"`);
          const isAborted = error.message.includes('net::ERR_ABORTED');
          if (!isSameTargetCollision && !isAborted) {
            throw error;
          }
          const landedOnPackageList = await this.page.waitForURL(
            (url) => url.origin === packageOrigin && url.pathname.startsWith('/spse/paket'),
            {
              waitUntil: 'domcontentloaded',
              timeout: 15000,
            }
          ).then(() => true).catch(() => false);
          if (!landedOnPackageList) {
            throw error;
          }
        }
      }
      if (await this.isAuthenticated(2000)) {
        authenticated = true;
        break;
      }
      const bypassBtn = this.page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i, });
      if (await bypassBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await bypassBtn.click({
          force: true,
          noWaitAfter: true
        });
      }
      await this.page.waitForTimeout(2000);
    }
    if (!authenticated) {
      throw new Error(
        `Login Kepala UKPBJ gagal. URL terakhir: ${new URL(this.page.url()).origin}${new URL(this.page.url()).pathname}`
      );
    }
    await joinConfiguredTrainingSession(this.page, baseUrl);
  }

  async isAuthenticated(timeout = 30000) {
    const navigationVisible = await this.page.getByRole('link', { name: /DAFTAR PAKET/i }).first().waitFor({
      state: 'visible',
      timeout
    }).then(() => true).catch(() => false);
    if (!navigationVisible) {
      return false;
    }
    const headerRole = this.page.getByRole('banner')
      .getByText(/Kepala UKPBJ/i).last();
    const headerRoleVisible = await headerRole.isVisible({ timeout: Math.min(timeout, 10000) }).catch(() => false);
    if (headerRoleVisible) return true;
    return this.page.getByText(/Kepala UKPBJ/i).last().isVisible({ timeout: Math.min(timeout, 10000) }).catch(() => false);
  }
}

instrumentStepEvidence(UkpbjLoginPage, { 'login': 'Login Kepala UKPBJ terverifikasi' });
