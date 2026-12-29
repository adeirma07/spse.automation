import { test } from '../../fixtures/base.fixture.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { readPackageManifest } from '../../utils/package-manifest.js';
import { ProcurementOfficerPage } from '../../pom/paket/procurement-officer.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  assertPpPrivateSession,
  buildPpSetupTime,
} from '../../utils/pp-workflow.js';

test('Flow PP 3 memetakan konfigurasi lanjutan paket', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
  spseBaseUrl,
  procurementOfficerLoginPage,
}, testInfo) => {
  test.setTimeout(300000);
  const actor = loadActorConfig('procurementOfficer');
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, {
    allowedStatuses: ['SENT_TO_PROCUREMENT_OFFICER'],
    requiredFields: ['procurementPackageId'],
  });
  if (!manifest.ppSchedulePlan?.persisted) {
    throw new Error('Flow PP 3 membutuhkan jadwal yang sudah persisted.');
  }

  const activePage = await procurementOfficerLoginPage.login(actor, spseBaseUrl);
  await new TrainingSessionPage(activePage).activateAndSetTime(
    assertPpPrivateSession(process.env.SPSE_TRAINING_SESSION || 33),
    process.env.SPSE_PP_SETUP_TIME || buildPpSetupTime(),
    {
      stageName: 'konfigurasi Pengadaan Langsung PP',
      returnUrl: activePage.url(),
    }
  );
  const procurementOfficerPage = new ProcurementOfficerPage(activePage, actor);
  const packageIdentity = await procurementOfficerPage
    .openAssignedPackage(manifest);
  const draftConfiguration = await procurementOfficerPage.inspectPage();
  const packageId = manifest.procurementPackageId;
  const configurationPages = await procurementOfficerPage
    .inspectConfigurationPages([
      `/spse/dokumennontender/${packageId}/ldk`,
      `/spse/dokumennontender/${packageId}/masaberlakupenawaran`,
      `/spse/dokumennontender/${packageId}/checklist`,
      `/spse/dokumennontender/${packageId}/spek`,
      `/spse/dokumennontender/${packageId}/docsskk`,
      `/spse/dokumennontender/${packageId}/docuraian`,
      `/spse/dokumennontender/${packageId}/lainnya`,
      `/spse/dokumennontender/${packageId}/surveyharga`,
      `/spse/nontender/${packageId}/kirimpesan`,
      `/spse/pilihpenyedia/${packageId}`,
    ]);
  await testInfo.attach('pp-config-links', {
    body: JSON.stringify({
      packageIdentity,
      draftConfiguration,
      configurationPages
    }, null, 2),
    contentType: 'application/json',
  });
});
