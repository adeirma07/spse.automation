import { test, expect } from '../../fixtures/base.fixture.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { readPackageManifest } from '../../utils/package-manifest.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';
import { ProcurementOfficerPage } from '../../pom/paket/procurement-officer.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  assertPpPrivateSession,
  buildPpSchedule,
  buildPpSetupTime,
} from '../../utils/pp-workflow.js';

test('Flow PP 2 membuka paket exact dengan identitas PP staging-2', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
  spseBaseUrl,
  procurementOfficerLoginPage,
}, testInfo) => {
  test.setTimeout(300000);
  const actor = loadActorConfig('procurementOfficer');
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, { allowedStatuses: ['SENT_TO_PROCUREMENT_OFFICER'], });

  const activePage = await procurementOfficerLoginPage.login(actor, spseBaseUrl);
  await new TrainingSessionPage(activePage).activateAndSetTime(
    assertPpPrivateSession(process.env.SPSE_TRAINING_SESSION || 33),
    process.env.SPSE_PP_SETUP_TIME || buildPpSetupTime(),
    {
      stageName: 'persiapan jadwal Pengadaan Langsung PP',
      returnUrl: activePage.url(),
    }
  );
  const procurementOfficerPage = new ProcurementOfficerPage(activePage, actor);
  const identity = await procurementOfficerPage.assertContext();
  expect(identity.actor.verified).toBe(true);

  const packageIdentity = await procurementOfficerPage.openAssignedPackage(manifest);
  const packageDetail = await procurementOfficerPage.inspectPage();
  const scheduleConfiguration = await procurementOfficerPage
    .openScheduleConfiguration();
  const scheduleEvidence = await procurementOfficerPage.configureSchedule(
    buildPpSchedule()
  );
  updatePackageManifest(process.env.SPSE_PACKAGE_MANIFEST, {
    procurementPackageId: packageIdentity.procurementId,
    ppSchedulePlan: scheduleEvidence,
  }, {
    expectedRevision: manifest.revision,
    actor: actor.displayName,
    reason: 'Lima tahap jadwal PP tersimpan dan diverifikasi setelah reload.',
  });
  await testInfo.attach('pp-package-page-schema', {
    body: JSON.stringify({
      packageIdentity,
      packageDetail,
      scheduleConfiguration,
      scheduleEvidence
    }, null, 2),
    contentType: 'application/json',
  });
});
