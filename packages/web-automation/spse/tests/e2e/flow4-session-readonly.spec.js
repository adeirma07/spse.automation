import { test, expect } from '../../fixtures/workflow.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { PACKAGE_STATUS } from '../../utils/package-manifest.js';

// eslint-disable-next-line playwright/no-skipped-test
test.skip(
  process.env.SPSE_RUN_FLOW4_SESSION_READONLY !== 'true',
  'Aktifkan SPSE_RUN_FLOW4_SESSION_READONLY=true untuk canary live tanpa mutasi.'
);

test('Flow 4 membaca jadwal sesi dari paket tanpa mutasi', { tag: ['@QA-T1', '@feature:flow4', '@e2e'], }, async ({
  page,
  spseBaseUrl,
  packageManifest,
  providerActor,
  flow4Scenario,
}, testInfo) => {
  test.setTimeout(300000);
  const { manifest } = packageManifest;
  expect(manifest.status).toBe(PACKAGE_STATUS.POKJA_APPROVED);

  const activePage = await new ProviderLoginPage(page).login(
    providerActor,
    spseBaseUrl
  );
  const packagePage = new ProviderPackagePage(activePage);
  const procurementPackageId = await packagePage.openAvailableNonTenderPackage(
    manifest
  );
  const schedule = await new TrainingSessionPage(activePage)
    .readPackageStageSchedule(procurementPackageId, flow4Scenario.stageName);

  expect(schedule.packageId).toBe(procurementPackageId);
  expect(schedule.stageName).toBe(flow4Scenario.stageName);
  expect(schedule.sessionTime).toMatch(/^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}$/);
  await testInfo.attach('flow4-session-readonly', {
    body: JSON.stringify({
      uiMode: process.env.SPSE_UI_MODE || 'legacy',
      baseUrl: new URL(spseBaseUrl).origin,
      procurementPackageId,
      schedule,
    }, null, 2),
    contentType: 'application/json',
  });
});
