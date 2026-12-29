import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { SelectionOfficerLoginPage as PokjaLoginPage } from '../../pom/auth/selection-officer-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { EvaluationPage } from '../../pom/paket/evaluation.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow8Data } from '../../fixtures/data/flow8.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import {
  readPackageManifest,
  transitionPackageManifest,
} from '../../utils/package-manifest.js';
import { assertEvaluationStageCapabilities } from '../../utils/evaluation-stage-capabilities.js';

test('Flow 8 Klarifikasi dan Negosiasi Teknis dan Harga oleh Pokja', { tag: ['@QA-T1', '@feature:flow8', '@e2e'], }, async ({ page, spseBaseUrl }) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, { requiredFields: ['procurementPackageId'], });
  expect(['FLOW7_QUALIFICATION_PROVEN', 'FLOW8_NEGOTIATION_COMPLETED'])
    .toContain(manifest.status);
  expect(manifest.procurementPackageId).toBeTruthy();

  const loginPage = new PokjaLoginPage(page);
  const activePage = await loginPage.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  const sessionPage = new TrainingSessionPage(activePage);
  const scheduleActivation = await activatePackageStageSession({
    sessionPage,
    sessionNumber: flow8Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow8Data.stageName,
    timeOverride: flow8Data.negotiationTime,
  });
  const packagePage = new PokjaApprovalPage(activePage);
  await packagePage.openAssignedPackage(manifest);
  const evaluationPage = new EvaluationPage(activePage);
  const evaluationUrl = await evaluationPage.open(manifest);
  await evaluationPage.openNegotiation(evaluationUrl, flow8Data.providerQuery);
  const capabilityEvidence = await evaluationPage
    .inspectCurrentStageCapabilities('negotiation');
  assertEvaluationStageCapabilities(capabilityEvidence);
  await evaluationPage.setNegotiatedItemPrice(flow8Data.finalItemPrice);
  const evidence = await evaluationPage.saveNegotiation();

  const updates = {
    ...buildPackageStageScheduleEvidence('flow8', scheduleActivation),
    flow8Provider: flow8Data.providerQuery,
    // Alias lama dipertahankan agar consumer manifest yang ada tetap bekerja.
    flow8NegotiationTime: scheduleActivation.appliedSessionTime,
    flow8FinalItemPrice: flow8Data.finalItemPrice,
    flow8TotalAfterTax: evidence.totalText,
    flow8NegotiationUrl: activePage.url(),
    flow8Evidence: evidence,
    flow8CapabilityEvidence: capabilityEvidence,
    flow8CompletedAt: new Date().toISOString(),
  };
  const latestManifest = readPackageManifest(manifestPath);
  if (latestManifest.status === 'FLOW7_QUALIFICATION_PROVEN') {
    transitionPackageManifest(manifestPath, {
      from: 'FLOW7_QUALIFICATION_PROVEN',
      to: 'FLOW8_NEGOTIATION_COMPLETED',
      expectedRevision: latestManifest.revision,
      updates,
      actor: 'flow8-negotiation.spec',
      reason: 'Hasil negosiasi tersimpan dan diverifikasi dari server',
    });
  } else if (latestManifest.status === 'FLOW8_NEGOTIATION_COMPLETED') {
    const sameRun = latestManifest.flow8Provider === updates.flow8Provider
      && latestManifest.flow8FinalItemPrice === updates.flow8FinalItemPrice
      && latestManifest.flow8TotalAfterTax === updates.flow8TotalAfterTax
      && latestManifest.flow8Evidence?.persisted?.persisted === true
      && latestManifest.procurementPackageId === manifest.procurementPackageId;
    if (!sameRun) {
      throw new Error(
        'Manifest Flow 8 sudah selesai tetapi evidence provider, harga, '
        + 'atau total berbeda dari state server.'
      );
    }
  } else {
    throw new Error(`Status manifest tidak valid untuk Flow 8: ${latestManifest.status}`);
  }
  expect(evidence.persisted.persisted).toBeTruthy();
  expect(
    evidence.alreadyPersisted
      || evidence.bodyText.includes('Data berhasil tersimpan')
  ).toBeTruthy();
});
