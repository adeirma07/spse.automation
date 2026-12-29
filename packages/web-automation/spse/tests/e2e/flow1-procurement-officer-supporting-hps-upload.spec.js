import { test, expect } from '../../fixtures/base.fixture.js';
import { readPackageManifest } from '../../utils/package-manifest.js';
import { ensurePpStagingLanding } from '../../utils/pp-workflow.js';

test('PPK mengunggah dan memverifikasi Data Dukung HPS', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
  spseBaseUrl,
  userPPKPP,
  nonTenderPPData,
  loginPage,
  formPaketPage,
}) => {
  test.setTimeout(300000);
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, { allowedStatuses: ['SENT_TO_PROCUREMENT_OFFICER'], });
  await loginPage.login(userPPKPP.username, userPPKPP.password, spseBaseUrl, {
    organization: nonTenderPPData.selection.loginOrganization,
    workUnit: nonTenderPPData.selection.loginWorkUnit,
  });
  await ensurePpStagingLanding(loginPage.page);

  const result = await formPaketPage.uploadDataDukungHps(
    manifest.packageId,
    nonTenderPPData.documents.supportingHps,
    { returnToStep3: false }
  );
  expect(result.fileName).toBe('datatest.pdf');
  await expect(loginPage.page.locator('#files tbody tr').filter({ hasText: result.fileName, })).toBeVisible();
});
