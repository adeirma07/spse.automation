import { LoginPage } from './login.page.js';

// OAP PP stays on the package origin. The older Pengadaan Langsung PP
// harness targets staging-2 and must not silently move this package there.
export class OapPpLoginPage extends LoginPage {
  createRetryLoginPage(page) {
    const retry = new OapPpLoginPage(page);
    retry.actor = this.actor;
    return retry;
  }

  async loginActor(actor, baseUrl) {
    this.actor = actor;
    return this.login(actor.username, actor.password, baseUrl, {
      organization: process.env.SPSE_PP_LOGIN_ORGANIZATION || process.env.SPSE_PPK_ORGANIZATION,
      workUnit: actor.workUnit,
      role: 'PP',
    });
  }

  async isAuthenticated(page = this.page, timeout = 30000) {
    try {
      const deadline = Date.now() + timeout;
      await page.getByRole('link', { name: /DAFTAR PAKET/i }).first().waitFor({
        state: 'visible',
        timeout
      });
      const normalize = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
      do {
        const header = await page.locator('header, [role="banner"]').allInnerTexts();
        const legacy = await page.locator('a[href*="access-management"]').allInnerTexts();
        const text = [...header, ...legacy].join(' ').replace(/\s+/g, ' ');
        const correctRole = normalize(text).includes(normalize(`PP - ${this.actor.workUnit}`))
          || legacy.some(value => /\s-\sPP\s-\s/.test(value)
            && normalize(value).includes(normalize(this.actor.workUnit)))
          || ((/\bPejabat\s+Pengadaan\b/i.test(text)
            || (/\bpp\b/i.test(text) && !/\bppk\b/i.test(text)))
            && normalize(text).includes(normalize(this.actor.workUnit)));
        if (correctRole && normalize(text).includes(normalize(this.actor.displayName))) return true;
        if (Date.now() < deadline) await page.waitForTimeout(250);
      } while (Date.now() < deadline);
      return false;
    } catch {
      return false;
    }
  }
}
