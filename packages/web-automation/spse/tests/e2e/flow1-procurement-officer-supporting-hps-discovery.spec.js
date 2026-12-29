import { test } from '../../fixtures/base.fixture.js';
import { readPackageManifest } from '../../utils/package-manifest.js';
import {
  assertPpStagingUrl,
  ensurePpStagingLanding,
} from '../../utils/pp-workflow.js';

test('Flow PP 1 memetakan Data Dukung HPS dari akun PPK', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async (
  {
    spseBaseUrl,
    userPPKPP,
    nonTenderPPData,
    loginPage,
  }, testInfo
) => {
  test.setTimeout(300000);
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, { allowedStatuses: ['SENT_TO_PROCUREMENT_OFFICER'], });
  await loginPage.login(
    userPPKPP.username,
    userPPKPP.password,
    spseBaseUrl,
    {
      organization: nonTenderPPData.selection.loginOrganization,
      workUnit: nonTenderPPData.selection.loginWorkUnit,
    }
  );
  const activePage = loginPage.page;
  await ensurePpStagingLanding(activePage);
  assertPpStagingUrl(activePage.url());
  const packageMenu = activePage.getByRole('link', {
    name: 'DAFTAR PAKET',
    exact: true,
  });
  await packageMenu.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await packageMenu.click();
  const nonTenderMenu = activePage.getByRole('link', {
    name: 'Non Tender',
    exact: true,
  });
  await nonTenderMenu.waitFor({
    state: 'visible',
    timeout: 20000,
  });
  await nonTenderMenu.click();
  await activePage.waitForLoadState('domcontentloaded');
  assertPpStagingUrl(activePage.url());

  const searchBox = activePage.getByRole('searchbox', { name: 'Cari:', });
  await searchBox.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await searchBox.fill(manifest.packageName);
  await searchBox.press('Enter');
  const rows = activePage.locator('table tbody tr').filter({ hasText: manifest.packageName, });
  await rows.first().waitFor({
    state: 'visible',
    timeout: 30000,
  });
  const rowCount = await rows.count();
  if (rowCount !== 1) {
    throw new Error(`Paket PPK exact harus unik pada daftar Non Tender; ditemukan ${rowCount} baris.`);
  }
  const rowLinks = await rows.first().locator('a').evaluateAll(links => links.map(link => ({
    label: (link.textContent || '').replace(/\s+/g, ' ').trim(),
    href: link.getAttribute('href'),
    pathname: new URL(link.href).pathname,
  })));
  const supportingHpsUrl = new URL(
    `/spse/dokumennontender/${manifest.packageId}/surveyhargappk`,
    activePage.url()
  );
  assertPpStagingUrl(supportingHpsUrl.href);
  await activePage.goto(supportingHpsUrl.href, { waitUntil: 'domcontentloaded', });
  assertPpStagingUrl(activePage.url());
  const evidence = await activePage.locator('main, body').first().evaluate(main => {
    const text = element => (element.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      text: text(main).slice(-2500),
      links: [...main.querySelectorAll('a')].map(link => ({
        label: text(link),
        pathname: new URL(link.href).pathname,
      })),
      buttons: [...main.querySelectorAll('button')].map(button => ({
        label: text(button),
        type: button.type,
        id: button.id,
      })),
      forms: [...main.querySelectorAll('form')].map(form => ({
        id: form.id,
        action: form.action,
        method: form.method,
        enctype: form.enctype,
      })),
      fileInputs: [...main.querySelectorAll('input[type="file"]')].map(input => ({
        id: input.id,
        name: input.name,
        accept: input.accept,
        formAction: input.form?.action || null,
        dataset: { ...input.dataset },
      })),
      uploadScripts: [...document.scripts].map(script => ({
        src: script.src,
        inline: script.src ? '' : (script.textContent || '').trim(),
      })).filter(script => /survey|upload|fileId|signed/i.test(
        `${script.src} ${script.inline}`
      )).map(script => ({
        src: script.src,
        inline: script.inline.slice(0, 5000),
      })),
    };
  });
  await testInfo.attach('ppk-supporting-hps-page', {
    body: JSON.stringify({
      pathname: new URL(activePage.url()).pathname,
      rowLinks,
      evidence,
    }, null, 2),
    contentType: 'application/json',
  });
});
