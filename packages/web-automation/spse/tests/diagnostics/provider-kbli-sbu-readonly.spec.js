import { writeDiagnostic } from '../../utils/diagnostic-output.js';
import { test } from '../../fixtures/workflow.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { ProviderOfferPage } from '../../pom/paket/provider-offer.page.js';

test('Penyedia target: baca KBLI dan SBU tanpa mengubah data', { tag: ['@QA-T1'] }, async ({
  page, providerActor, spseBaseUrl, packageManifest,
}, testInfo) => {
  test.setTimeout(300000);
  const active = await new ProviderLoginPage(page).login(providerActor, spseBaseUrl);
  await new ProviderPackagePage(active).openAcceptedNonTenderPackageFromHome(packageManifest.manifest);
  const editLink = active.getByRole('link', { name: /^(Kirim Data|Ubah Data)$/ });
  if (await editLink.count()) {
    await new ProviderOfferPage(active).openQualificationFromPackage();
  } else {
    const preview = active.getByRole('row').filter({ hasText: 'Dokumen Kualifikasi' })
      .getByRole('link', {
        name: 'Lihat Data',
        exact: true
      });
    const href = await preview.getAttribute('href');
    await active.goto(new URL(href, active.url()).href, { waitUntil: 'domcontentloaded' });
  }
  // Limit future audit output to business permits; do not print NIK/address
  // from unrelated management/personnel sections of the qualification preview.
  const text = (await active.locator('main, #main').first().innerText()).split('\nAKTA')[0];
  await testInfo.attach('qualification-readonly', {
    body: JSON.stringify({ text }, null, 2),
    contentType: 'application/json'
  });
  const permits = active.getByRole('table').filter({ hasText: 'Sertifikat Badan Usaha (SBU)' }).first();
  if (await permits.count()) await permits.screenshot({ path: testInfo.outputPath('business-permits.png') });
  writeDiagnostic('QUALIFICATION_READONLY', JSON.stringify({ text }));
});
