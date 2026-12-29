import { writeDiagnostic } from '../../utils/diagnostic-output.js';
import { test } from '../../fixtures/base.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';

let activeAuditCompany;

class AuditProviderLogin extends ProviderLoginPage {
  async login({
    username, password, displayName
  }, baseUrl, attempt = 1) {
    // Retain the explicit company on bounded SSO retries instead of falling
    // back to ANGSAE BARU for a different account's role picker.
    this.providerDisplayName = displayName || activeAuditCompany;
    return PokjaLoginPage.prototype.login.call(this, {
      username,
      password
    }, baseUrl, attempt);
  }
  async readIdentity(page) {
    const identity = page.getByRole('banner').getByText(/^Admin - /).last();
    await identity.waitFor({
      state: 'visible',
      timeout: 30000
    });
    this.providerDisplayName = (await identity.innerText()).replace(/^Admin - /, '').trim();
  }

  async selectPokjaRole(page) {
    await this.bypassSecurityKey(page);
    const navigation = page.getByRole('link', { name: /^Paket Baru$/i }).first();
    if (!await navigation.isVisible()) {
      const rows = page.getByRole('row').filter({
        has: page.getByRole('cell', {
          name: this.providerDisplayName,
          exact: true
        })
      })
        .filter({ hasText: /ADMIN COMPANY/i });
      await rows.first().waitFor({
        state: 'visible',
        timeout: 30000
      });
      if (await rows.count() !== 1) throw new Error('Akun mempunyai lebih dari satu role penyedia; pilihan perusahaan diperlukan.');
      await rows.getByRole('button', {
        name: 'Masuk',
        exact: true
      }).click();
    }
    // The access picker stores the selected company but does not render the
    // SPSE header. The parent login navigates to /spse/home and verifies it.
  }
}

for (const { account, targetCompany } of [
  {
    account: 4,
    targetCompany: 'BANJIR MAS JAYA'
  },
  {
    account: 4,
    targetCompany: 'SINAR NUANSA INDAH'
  },
  {
    account: 2,
    targetCompany: 'ANTAR PULAU EMAS'
  },
  {
    account: 2,
    targetCompany: 'HAROMAIN'
  },
]) {
  test(`Pengadaan${account} ${targetCompany}: KBLI/SBU read-only`, { tag: ['@QA-T1'] }, async ({ page, spseBaseUrl }, testInfo) => {
    test.setTimeout(300000);
    activeAuditCompany = targetCompany;
    const login = process.env.SPSE_AUDIT_PRODUCTION_LOGIN === 'true'
      ? new ProviderLoginPage(page) : new AuditProviderLogin(page);
    const active = await login.login({
      username: `akunpengadaan${account}@mailnesia.com`,
      password: process.env.SPSE_PROVIDER_PASSWORD,
      displayName: targetCompany
    }, spseBaseUrl);
    if (login instanceof AuditProviderLogin) await login.readIdentity(active);
    const company = login.providerDisplayName;
    if (company !== targetCompany) throw new Error('Perusahaan aktif berbeda dengan target audit.');
    const packages = new ProviderPackagePage(active);
    await packages.openNonTenderList(active.getByRole('link', { name: /^Beranda$/i }).first());
    const hrefs = await active.locator('a[href*="/spse/nontender/"]').evaluateAll(nodes => [...new Set(nodes.map(n => n.getAttribute('href')))]);
    let evidence = {
      account,
      company,
      qualificationFound: false
    };
    for (const href of hrefs.slice(0, 10)) {
      await active.goto(new URL(href, active.url()).href, { waitUntil: 'domcontentloaded' });
      const preview = active.getByRole('link', {
        name: 'Lihat Data',
        exact: true
      }).first();
      if (!await preview.isVisible()) continue;
      const previewHref = await preview.getAttribute('href');
      if (!previewHref?.includes('/kualifikasinontender/')) continue;
      await active.goto(new URL(previewHref, active.url()).href, { waitUntil: 'domcontentloaded' });
      const bodyText = await active.locator('main, #main').first().innerText();
      const text = bodyText.split('\nAKTA')[0];
      const oapMatch = bodyText.match(/Penyedia OAP\s+(Ya|Tidak)/i);
      evidence = {
        account,
        company,
        qualificationFound: true,
        sourcePath: new URL(active.url()).pathname,
        providerOap: oapMatch?.[1] || 'Not displayed',
        text
      };
      const permits = active.getByRole('table').filter({ hasText: 'Sertifikat Badan Usaha (SBU)' }).first();
      if (await permits.count()) await permits.screenshot({ path: testInfo.outputPath(`pengadaan${account}-sbu.png`) });
      break;
    }
    await testInfo.attach(`pengadaan${account}-readonly`, {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json'
    });
    writeDiagnostic('PROVIDER_AUDIT', JSON.stringify(evidence));
  });
}
