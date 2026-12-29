import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

test('OAP: status kontrak Selesai setelah persetujuan penyedia', { tag: ['@QA-T1', '@e2e'] }, async ({
  page, spseBaseUrl, userPPK, packageManifest
}) => {
  test.skip(process.env.SPSE_OAP_COMPLETION !== 'true', 'Opt-in verifikasi penyelesaian OAP.');
  test.setTimeout(240000);
  const { manifest, manifestPath } = packageManifest;
  expect(manifest.oapSellerApproval?.decision.data?.decidePaymentOutsideSystem?.isSuccess).toBe(true);
  expect(Number(manifest.oapPhysicalProgress?.persisted)).toBe(100);
  const active = await new LoginPage(page).login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT,
  });
  const listUrl = new URL(`/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`, spseBaseUrl).href;
  const row = active.locator('table tbody tr').filter({ has: active.locator(`a[href*="${manifest.flow10SppbjId}"]`) });
  const observations = [];
  await expect.poll(async () => {
    await active.goto(listUrl, { waitUntil: 'domcontentloaded' });
    await expect(row).toHaveCount(1);
    const status = (await row.locator('td').nth(8).innerText()).trim();
    observations.push({
      status,
      observedAt: new Date().toISOString()
    });
    return status;
  }, {
    timeout: 120000,
    intervals: [2000, 5000, 10000]
  }).toBe('Selesai');
  await captureGuideStep(active, {
    instruction: 'Status akhir kontrak OAP Selesai pada login baru PPK',
    action: 'Validasi',
    target: row,
    expected: 'Paket baru berstatus Selesai setelah persetujuan penyedia.'
  });
  await active.reload({ waitUntil: 'domcontentloaded' });
  await expect(row.locator('td').nth(8)).toHaveText('Selesai');
  updatePackageManifest(manifestPath, {
    oapFinalStatus: {
      status: 'Selesai',
      packageId: manifest.procurementPackageId,
      sppbjId: manifest.flow10SppbjId,
      observations,
      row: await row.innerText(),
      verifiedAt: new Date().toISOString(),
      source: 'fresh-PPK-login-and-reload-after-seller-approval',
    }
  });
});
