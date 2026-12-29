import { writeDiagnostic } from '../../utils/diagnostic-output.js';
import { test } from '../../fixtures/base.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let requestedCompany;
class ListAuditLogin extends ProviderLoginPage {
  async isAuthenticated(page, timeout = 30000) {
    const navigation = page.getByRole('link', { name: /^Paket Baru$/i }).first();
    if (!await navigation.waitFor({
      state: 'visible',
      timeout
    }).then(() => true).catch(() => false)) return false;
    const header = page.getByRole('banner').getByText(/^Admin - /).last();
    if (!await header.isVisible()) return false;
    const actual = (await header.innerText()).replace(/^Admin - /, '').trim();
    const normalize = value => value.replace(/^PT\.?\s+/i, '').replace(/\s+/g, ' ').toUpperCase();
    if (normalize(actual) !== normalize(requestedCompany)) return false;
    this.providerDisplayName = actual;
    return true;
  }
  async login({
    username, password, displayName
  }, baseUrl, attempt = 1) {
    this.providerDisplayName = displayName || requestedCompany;
    return PokjaLoginPage.prototype.login.call(this, {
      username,
      password
    }, baseUrl, attempt);
  }
  async selectPokjaRole(page) {
    await this.bypassSecurityKey(page);
    if (await page.getByRole('link', { name: /^Paket Baru$/i }).first().isVisible()) return;
    const pattern = new RegExp(`^(?:PT\\.?\\s+)?${escape(requestedCompany).replace(/\s+/g, '\\s+')}$`, 'i');
    const rows = page.getByRole('row').filter({ has: page.getByRole('cell', { name: pattern }) }).filter({ hasText: /ADMIN COMPANY|Penyedia/i });
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    if (await rows.count() !== 1) throw new Error('Perusahaan target harus cocok tepat satu role.');
    this.providerDisplayName = (await rows.getByRole('cell').first().innerText()).trim();
    await rows.getByRole('button', {
      name: 'Masuk',
      exact: true
    }).click();
  }
}

for (const [account, name] of [[23, 'DANUREKSA SARANA CIPTA'], [30, 'SURYA MARZQ KONSULTINDO'], [24, 'ARMUDI PRADANA KONSULTAN'], [21, 'PETRA PENIDA ENERGI INDONESIA'], [27, 'SOLUSI UTAMA KONSULTAN']]) {
  test(`Pengadaan${account} ${name}: SBU KBKI read-only`, { tag: ['@QA-T1'] }, async ({ page, spseBaseUrl }, testInfo) => {
    test.setTimeout(300000);
    requestedCompany = name;
    const login = new ListAuditLogin(page);
    const active = await login.login({
      username: `akunpengadaan${account}@mailnesia.com`,
      password: process.env.SPSE_PROVIDER_PASSWORD,
      displayName: name
    }, spseBaseUrl);
    const company = login.providerDisplayName;
    writeDiagnostic('AUDIT_LOGIN_CONFIRMED', JSON.stringify({
      account,
      company
    }));
    await new ProviderPackagePage(active).openNonTenderList(active.getByRole('link', { name: /^Beranda$/i }).first());
    await active.waitForFunction(() => document.querySelector('main a[href*="/spse/nontender/"]')
      || document.body.innerText.includes('Belum ada paket aktif'), undefined, { timeout: 20000 }).catch(() => null);
    let hrefs = await active.locator('a[href*="/spse/nontender/"]').evaluateAll(nodes => [...new Set(nodes.map(n => n.getAttribute('href')))]);
    if (!hrefs.length) {
      await active.getByRole('main').getByRole('button', {
        name: 'Tender',
        exact: true
      }).click();
      await active.waitForTimeout(1500);
      hrefs = await active.locator('main table a[href], #main table a[href]').evaluateAll(nodes => [...new Set(nodes.map(n => n.getAttribute('href')))]);
    }
    let evidence = {
      account,
      company,
      qualificationFound: false,
      inspectedPackageLimit: 10,
      packagesVisible: hrefs.length
    };
    for (const href of hrefs.slice(0, 10)) {
      await active.goto(new URL(href, active.url()).href, { waitUntil: 'domcontentloaded' });
      const preview = active.getByRole('link', {
        name: 'Lihat Data',
        exact: true
      }).first();
      if (!await preview.waitFor({
        state: 'visible',
        timeout: 3000
      }).then(() => true).catch(() => false)) continue;
      const previewHref = await preview.getAttribute('href');
      if (!previewHref?.includes('/kualifikasi')) continue;
      await active.goto(new URL(previewHref, active.url()).href, { waitUntil: 'domcontentloaded' });
      const body = await active.locator('main, #main').first().innerText();
      const experienceLinks = await active.locator('a[href*="/pengalaman?"]').evaluateAll(nodes => [...new Set(nodes.map(n => n.getAttribute('href')))]);
      const kbkiEvidence = [];
      for (const experienceHref of experienceLinks.slice(0, 5)) {
        const detail = await active.context().newPage();
        try {
          await detail.goto(new URL(experienceHref, active.url()).href, { waitUntil: 'domcontentloaded' });
          const rows = await detail.getByRole('row').filter({ hasText: /KBKI/i }).allInnerTexts();
          const fields = await detail.locator('[id*="kbki" i], [name*="kbki" i]').evaluateAll(nodes => nodes.map(n => ({
            id: n.id,
            name: n.getAttribute('name'),
            text: n.textContent?.trim(),
            value: n.value || ''
          })));
          kbkiEvidence.push({
            sourcePath: new URL(detail.url()).pathname,
            rows,
            fields
          });
        } finally { await detail.close(); }
      }
      evidence = {
        account,
        company,
        qualificationFound: true,
        sourcePath: new URL(active.url()).pathname,
        permitsText: body.split('\nAKTA')[0],
        providerOap: body.match(/Penyedia OAP\s+(Ya|Tidak)/i)?.[1] || 'Not displayed',
        kbkiEvidence
      };
      const permits = active.getByRole('table').filter({ hasText: 'Sertifikat Badan Usaha (SBU)' }).first();
      if (await permits.count()) await permits.screenshot({ path: testInfo.outputPath(`pengadaan${account}-sbu.png`) });
      break;
    }
    if (!evidence.qualificationFound) {
      const identity = active.getByRole('banner').getByText(/^Admin - /).last();
      await identity.click();
      evidence.profileNavigation = await active.locator('[role="menu"] a, [role="menuitem"]').evaluateAll(nodes => nodes.map(n => ({
        text: n.textContent?.trim(),
        href: n.getAttribute('href')
      })));
      evidence.profileLinks = await active.locator('a:visible').evaluateAll(nodes => nodes.filter(n => /Profil|Manajemen|Data Penyedia|SIKaP|VMS|Akun/i.test(n.textContent || '')).map(n => ({
        text: n.textContent?.trim(),
        href: n.getAttribute('href')
      })));
      await active.screenshot({
        path: testInfo.outputPath(`pengadaan${account}-profile-navigation.png`),
        fullPage: true
      });
    }
    await testInfo.attach('provider-readonly', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json'
    });
    writeDiagnostic('OAP_LIST_AUDIT', JSON.stringify(evidence));
  });
}
