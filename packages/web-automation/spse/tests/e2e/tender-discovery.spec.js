import { test } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { TenderPage } from '../../pom/paket/tender.page.js';
import { loginTenderActor, loginTenderAtHost } from '../../tender/session.js';
import { selectPackageHost } from '../../tender/package-route.js';

test('Inspeksi RUP Tender tanpa membuat paket', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_TENDER_DISCOVER !== 'true', 'Gunakan runner Tender --discover.');
  test.setTimeout(240000);
  const scenario = createTenderWorkflowData();
  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: []
    },
    ignoreHTTPSErrors: true
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'ppk');
    const route = await selectPackageHost(page, scenario, (tab, url) => loginTenderAtHost(tab, 'ppk', url));
    const tender = new TenderPage(route.page);
    await tender.selectSatkerAndMetode(scenario.packageData.selection);
    const yearOptions = await route.page.locator('#tahun option').evaluateAll(options => options.map(option => ({
      value: option.value,
      label: option.textContent.trim(),
    })));
    const plannedHps = scenario.hpsItems.reduce((sum, item) => sum + Number(item.harga), 0);
    const candidates = [];
    let selected;
    let selectedYear = scenario.packageData.selection.tahun;
    const inspectYear = async year => {
      await tender.selectSatkerAndMetode({
        ...scenario.packageData.selection,
        tahun: year
      });
      const rows = await tender.availableRups();
      candidates.push(...rows.map(row => ({
        ...row,
        tahun: year
      })));
      if (selected) return;
      try {
        selected = await tender.chooseEligibleRup({
          rupId: scenario.rupId,
          rupName: scenario.rupName,
          plannedHps
        });
        selectedYear = year;
      } catch {
        // Keep searching the server-provided year options; nothing is created.
      }
    };
    await inspectYear(scenario.packageData.selection.tahun);
    for (const option of yearOptions) {
      if (selected) break;
      if (!/^\d{4}$/.test(option.label) || option.label === scenario.packageData.selection.tahun) continue;
      await inspectYear(option.label);
    }
    const tableText = await route.page.locator('table tbody tr').allTextContents();
    const report = {
      baseUrl: route.baseUrl,
      satker: scenario.rupWorkUnit,
      yearOptions,
      candidates,
      selected: selected ? {
        ...selected,
        tahun: selectedYear
      } : null,
      tableText,
      reason: selected ? null : 'Tidak ada RUP eligible pada seluruh tahun yang tersedia.',
      packageCreated: false
    };
    await testInfo.attach('tender-rup-discovery', {
      body: JSON.stringify(report, null, 2),
      contentType: 'application/json'
    });
    await testInfo.attach('tender-rup', {
      body: await route.page.screenshot({ fullPage: true }),
      contentType: 'image/png'
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    await context.close();
  }
});
