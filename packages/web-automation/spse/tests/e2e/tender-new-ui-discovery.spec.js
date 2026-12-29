import { test } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { NewUiTenderPage } from '../../pom/new-ui/tender.page.js';
import { loginTenderActor } from '../../tender/session.js';

test('Inspeksi kandidat RUP Tender pada UI baru tanpa membuat paket', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_TENDER_NEW_UI_DISCOVER !== 'true', 'Set SPSE_TENDER_NEW_UI_DISCOVER=true untuk inspeksi UI baru read-only.');
  test.setTimeout(240000);
  const scenario = createTenderWorkflowData();
  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: []
    },
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta',
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'ppk');
    const newPackageLink = page.getByRole('link', { name: /PAKET BARU/i }).first();
    if (await newPackageLink.isVisible()) {
      await newPackageLink.click();
    } else {
      await page.locator('a, button').filter({ hasText: /PAKET BARU|Buat Paket/i }).first().click();
    }
    const tender = new NewUiTenderPage(page);
    await tender.selectSatkerAndMetode(scenario.packageData.selection);
    const candidates = await tender.availableRups();
    const exact = candidates.filter(candidate => candidate.rupId === String(scenario.rupId));
    const report = {
      baseUrl: new URL(page.url()).origin,
      organization: scenario.organization,
      ppkWorkUnit: scenario.workUnit,
      rupWorkUnit: scenario.rupWorkUnit,
      filters: scenario.packageData.selection,
      candidates,
      selected: exact.length === 1 ? exact[0] : null,
      packageCreated: false,
      verifiedAt: new Date().toISOString(),
    };
    await testInfo.attach('tender-new-ui-discovery', {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json',
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    await context.close();
  }
});
