import { writeDiagnostic } from '../../utils/diagnostic-output.js';
import { test } from '../../fixtures/workflow.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';

test('Cari Pengadaan4 dan Pengadaan2 pada katalog penyedia tanpa menambahkan', { tag: ['@QA-T1'] }, async ({
  page, spseBaseUrl, pokjaOneActor, packageManifest,
}, testInfo) => {
  test.setTimeout(300000);
  const active = await new PokjaLoginPage(page).login(pokjaOneActor, spseBaseUrl);
  await new PokjaApprovalPage(active).openAssignedPackage(packageManifest.manifest);
  await active.getByRole('link', { name: /Pilih Penyedia/ }).click();
  const results = [];
  for (const query of ['akunpengadaan4', 'akunpengadaan2']) {
    await active.getByTestId('pilih-penyedia-pl-nama-input').fill(query);
    await active.getByTestId('pilih-penyedia-pl-cari-button').click();
    await active.waitForTimeout(1500);
    const rows = active.getByRole('row').filter({ hasText: query });
    const text = await rows.allInnerTexts();
    const links = await rows.locator('a').evaluateAll(nodes => nodes.map(n => ({
      text: n.textContent.trim(),
      href: n.getAttribute('href')
    })));
    results.push({
      query,
      text,
      links
    });
  }
  await testInfo.attach('catalog-readonly', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json'
  });
  writeDiagnostic('CATALOG_READONLY', JSON.stringify(results));
});
