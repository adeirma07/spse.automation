import { completePreproductionCredentials } from '../../utils/preproduction-credentials.js';
import { PokjaLoginPage } from './pokja-login.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class ProviderLoginPage extends PokjaLoginPage {
  get actorLabel() {
    return 'Penyedia';
  }

  async login({
    username,
    password,
    displayName = 'ANGSAE BARU',
  }, baseUrl, loginAttempt = 1) {
    if (!username || !password) {
      throw new Error('Kredensial Penyedia belum dikonfigurasi.');
    }
    if (!displayName?.trim()) throw new Error('Nama tampilan Penyedia belum dikonfigurasi.');
    this.providerDisplayName = displayName.trim() === '*' ? null : displayName.trim();
    const activePage = await super.login({
      username,
      password
    }, baseUrl, loginAttempt);
    if (!await this.isAuthenticated(activePage)) {
      throw new Error(`Login Penyedia gagal. URL terakhir: ${activePage.url()}`);
    }
    return activePage;
  }

  async completeCredentials(username, password) {
    if (await completePreproductionCredentials(this.page, username, password)) return;
    const emailInput = this.page.getByRole('textbox', { name: 'Alamat email' });
    if (!await emailInput.isVisible({ timeout: 15000 }).catch(() => false)) {
      return;
    }
    await captureGuideStep(this.page, {
      instruction: 'Isi Alamat email akun Penyedia',
      action: 'Isi',
      target: emailInput,
      expected: 'Email Penyedia siap diproses.',
    });
    await emailInput.fill(username);
    await this.page.getByRole('button', {
      name: 'Lanjut',
      exact: true,
    }).click({ noWaitAfter: true });

    const passwordInput = this.page.getByRole('textbox', { name: 'Sandi' })
      .or(this.page.locator('input[name="password"], input[type="password"]')).first();
    await passwordInput.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Isi Sandi akun Penyedia',
      action: 'Isi',
      target: passwordInput,
      expected: 'Sandi tersimpan secara tersensor.',
    });
    await passwordInput.fill(password);
    await this.page.getByRole('button', {
      name: 'Lanjut',
      exact: true,
    }).click({ noWaitAfter: true });
    await this.page.waitForTimeout(2000);
  }

  async selectPokjaRole(page) {
    await this.bypassSecurityKey(page);
    await page.waitForTimeout(1200);
    if (await this.isAuthenticated(page, 3000)) {
      return;
    }

    if (!this.providerDisplayName) {
      const providerRows = page.getByRole('row').filter({ hasText: /\bPenyedia\b|ADMIN COMPANY/i });
      await providerRows.first().waitFor({
        state: 'visible',
        timeout: 30000,
      });
      const companies = await providerRows.evaluateAll(rows => rows
        .filter(row => /\bAktif\b/i.test(row.innerText)
          && [...row.querySelectorAll('button')].some(button => !button.disabled))
        .map(row => row.querySelector('td')?.textContent?.trim())
        .filter(Boolean)
        .sort((left, right) => left.localeCompare(right, 'id')));
      if (!companies.length) throw new Error('Tidak ada role perusahaan Penyedia yang aktif.');
      this.providerDisplayName = companies[0];
      const targetRow = page.getByRole('row').filter({
        has: page.getByRole('cell', {
          name: this.providerDisplayName,
          exact: true
        }),
      }).first();
      const target = targetRow.getByRole('button', {
        name: 'Masuk',
        exact: true,
      })
        .or(targetRow.locator('button[id^="login-pesona-"]')).first();
      await target.waitFor({
        state: 'visible',
        timeout: 20000,
      });
      await target.click();
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      return;
    }

    const desiredRows = page.locator('tr')
      .filter({ has: page.getByRole('cell', { name: new RegExp(`^${escapeRegExp(this.providerDisplayName)}$`, 'i') }) })
      .filter({ hasText: /\bPenyedia\b|ADMIN COMPANY/i, });
    await desiredRows.first().waitFor({
      state: 'visible',
      // Three independent provider sessions can make the SSO role list load
      // more slowly during a parallel QA batch.
      timeout: 60000
    });
    const matchingRows = await desiredRows.count();
    if (matchingRows !== 1) {
      throw new Error(
        `Role Penyedia "${this.providerDisplayName}" harus tepat satu, `
        + `aktual ${matchingRows}.`
      );
    }
    const target = desiredRows.getByRole('button', {
      name: 'Masuk',
      exact: true
    })
      .or(desiredRows.locator('button[id^="login-pesona-"]')).first();
    await target.waitFor({
      state: 'visible',
      timeout: 20000
    });
    await captureGuideStep(page, {
      instruction: `Pilih role Penyedia ${this.providerDisplayName}`,
      action: 'Pilih',
      target,
      expected: 'Dashboard Penyedia terbuka.',
    });
    await target.click();
    await page.waitForLoadState('domcontentloaded').catch(() => null);
  }

  async isAuthenticated(page, timeout = 30000) {
    const navigation = page.getByRole('link', { name: /DAFTAR PAKET|PAKET BARU/i, }).first();
    const navigationReady = process.env.SPSE_UI_MODE === 'new'
      ? await navigation.waitFor({
        state: 'visible',
        timeout
      }).then(() => true).catch(() => false)
      : await navigation.waitFor({
        state: 'visible',
        timeout
      }).then(() => true).catch(() => false);
    if (!navigationReady) {
      return false;
    }
    if (process.env.SPSE_UI_MODE === 'new') {
      const headerIdentity = page.getByRole('banner').getByText(/^Admin - /).last();
      const visible = await headerIdentity.waitFor({
        state: 'visible',
        timeout: 10000
      })
        .then(() => true).catch(() => false);
      if (!visible) return false;
      const actual = (await headerIdentity.innerText()).replace(/^Admin - /, '').trim();
      if (!this.providerDisplayName) this.providerDisplayName = actual;
      return actual.toLowerCase() === this.providerDisplayName.toLowerCase();
    }
    if (!this.providerDisplayName) return false;
    const identityPattern = new RegExp(
      `${escapeRegExp(this.providerDisplayName)}\\s*-\\s*Penyedia`,
      'i'
    );
    return page.getByText(identityPattern).first()
      .waitFor({
        state: 'visible',
        timeout: Math.min(timeout, 10000)
      }).then(() => true).catch(() => false);
  }
}
