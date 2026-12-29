import fs from 'fs';
import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { readPackageManifest } from '../../utils/package-manifest.js';

function safeName(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function snapshot(page) {
  await page.locator('body').waitFor({
    state: 'visible',
    timeout: 30000
  });
  await page.waitForTimeout(1200);
  await page.waitForLoadState('domcontentloaded').catch(() => null);
  return page.evaluate(() => ({
    url: location.href,
    text: (document.body.innerText || '').replace(/\s+/g, ' ').trim(),
    links: [...document.querySelectorAll('a')].map((element) => ({
      text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
      href: element.href,
    })).filter(({ text }) => text),
    buttons: [...document.querySelectorAll('button, input[type="submit"]')]
      .map((element) => ({
        text: (element.textContent || element.value || '').replace(/\s+/g, ' ').trim(),
        id: element.id || null,
        name: element.getAttribute('name'),
        value: element.getAttribute('value'),
        disabled: element.disabled,
      })).filter(({ text }) => text),
    forms: [...document.querySelectorAll('form')].map((element) => ({
      id: element.id || null,
      action: element.action,
      method: element.method,
    })),
  }));
}

test('inspeksi read-only permukaan persiapan dan persetujuan Pokja', { tag: ['@QA-T1', '@e2e'], }, async ({
  browser,
  spseBaseUrl,
}, testInfo) => {
  test.setTimeout(300000);
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, { allowedStatuses: ['SENT_TO_POKJA', 'POKJA_1_APPROVED', 'POKJA_2_APPROVED', 'POKJA_APPROVED'], });
  const root = path.resolve(process.env.SPSE_PREPARATION_EVIDENCE_DIR || testInfo.outputDir);
  fs.mkdirSync(root, { recursive: true });
  const context = await browser.newContext();
  try {
    const initialPage = await context.newPage();
    const activePage = await new PokjaLoginPage(initialPage).login({
      username: process.env.SPSE_POKJA_1_USERNAME,
      password: process.env.SPSE_POKJA_1_PASSWORD,
      index: 1,
      label: 'Pokja 1',
    }, spseBaseUrl);
    const approval = new PokjaApprovalPage(activePage);
    await approval.openAssignedPackage(manifest);

    const mainSnapshot = await snapshot(activePage);
    await activePage.screenshot({
      path: path.join(root, '01-halaman-paket.png'),
      fullPage: true
    });
    fs.writeFileSync(path.join(root, '01-halaman-paket.json'), JSON.stringify(mainSnapshot, null, 2));
    expect(mainSnapshot.text).toContain(manifest.packageName);

    const targets = [
      ['persyaratan-kualifikasi', /Persyaratan Kualifikasi/i],
      ['jadwal-paket', /Jadwal Paket/i],
      ['pilih-penyedia', /Pilih Penyedia/i],
    ];
    for (const [label, matcher] of targets) {
      const link = mainSnapshot.links.find(({ text }) => matcher.test(text));
      if (!link) continue;
      await activePage.goto(link.href, { waitUntil: 'domcontentloaded' });
      // goto sudah menunggu DOM; snapshot memeriksa body sebelum membacanya.
      const state = await snapshot(activePage);
      await activePage.screenshot({
        path: path.join(root, `${safeName(label)}.png`),
        fullPage: true,
      });
      fs.writeFileSync(
        path.join(root, `${safeName(label)}.json`),
        JSON.stringify(state, null, 2)
      );
    }
  } finally {
    await context.close();
  }
});
