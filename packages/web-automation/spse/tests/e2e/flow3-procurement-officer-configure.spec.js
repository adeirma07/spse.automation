import { test, expect } from '../../fixtures/base.fixture.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import {
  readPackageManifest,
  updatePackageManifest,
} from '../../utils/package-manifest.js';
import { ProcurementOfficerPage } from '../../pom/paket/procurement-officer.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  assertPpPrivateSession,
  buildPpSetupTime,
} from '../../utils/pp-workflow.js';

test('Flow PP 3 melengkapi draft Pengadaan Langsung', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
  spseBaseUrl,
  procurementOfficerLoginPage,
  procurementOfficerConfigurationData,
}) => {
  test.setTimeout(600000);
  const actor = loadActorConfig('procurementOfficer');
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, {
    allowedStatuses: ['SENT_TO_PROCUREMENT_OFFICER'],
    requiredFields: ['procurementPackageId'],
  });
  expect(manifest.ppSchedulePlan?.persisted).toBe(true);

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
  const evidence = await procurementOfficerPage.configureDraft(
    manifest,
    procurementOfficerConfigurationData
  );
  updatePackageManifest(process.env.SPSE_PACKAGE_MANIFEST, { ppConfigurationEvidence: evidence, }, {
    expectedRevision: manifest.revision,
    actor: actor.displayName,
    reason: 'Konfigurasi draft Pengadaan Langsung PP lengkap dan terbaca ulang.',
  });
});
