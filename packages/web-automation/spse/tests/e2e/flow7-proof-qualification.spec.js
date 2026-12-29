import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { SelectionOfficerLoginPage as PokjaLoginPage } from '../../pom/auth/selection-officer-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { EvaluationPage } from '../../pom/paket/evaluation.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow7Data } from '../../fixtures/data/flow7.data.js';
import {
  readPackageManifest,
  transitionPackageManifest,
} from '../../utils/package-manifest.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import {
  assertFlow7EvaluationPrerequisite,
  getFlow7ResumableStatuses,
  resolveFlow7Provider,
} from '../../utils/flow7-integrity.js';
import { assertDateTimeRangeWithinStage } from '../../utils/training-schedule.js';
import { isFlow7ProofUnchanged } from '../../utils/flow7-idempotency.js';
import { runOptionalPostalEmailValidation } from '../../utils/postal-email-validator.js';

test('Flow 7 Pembuktian Kualifikasi oleh Pokja', { tag: ['@QA-T1', '@feature:flow7', '@e2e'], }, async ({ page, spseBaseUrl }) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, {
    allowedStatuses: getFlow7ResumableStatuses(),
    requiredFields: [
      'procurementPackageId',
      'acceptedByProvider',
      'flow7EvaluationValidatedAt',
    ],
  });
  expect(() => assertFlow7EvaluationPrerequisite(manifest)).not.toThrow();
  const providerQuery = resolveFlow7Provider(
    manifest,
    flow7Data.providerQuery
  );

  const loginPage = new PokjaLoginPage(page);
  const activePage = await loginPage.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  const sessionPage = new TrainingSessionPage(activePage);
  const scheduleActivation = await activatePackageStageSession({
    sessionPage,
    sessionNumber: flow7Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow7Data.stageName,
    timeOverride: flow7Data.proofTime,
  });
  const expectedProofDate = process.env.SPSE_FLOW7_EXPECTED_PROOF_DATE;
  if (expectedProofDate && (
    scheduleActivation.start.split(' ')[0] !== expectedProofDate
    || scheduleActivation.end.split(' ')[0] !== expectedProofDate
  )) {
    throw new Error(`Tanggal pembuktian kualifikasi (${scheduleActivation.start} - ${scheduleActivation.end}) tidak sesuai ${expectedProofDate}.`);
  }
  const packagePage = new PokjaApprovalPage(activePage);
  await packagePage.openAssignedPackage(manifest);
  const evaluationPage = new EvaluationPage(activePage);
  const evaluationUrl = await evaluationPage.open(manifest);
  await evaluationPage.openParticipant(providerQuery);
  const invitation = {
    ...flow7Data.invitation,
    start: flow7Data.invitation.start || scheduleActivation.start,
    end: flow7Data.invitation.end || scheduleActivation.end,
  };
  const invitationChronology = assertDateTimeRangeWithinStage({
    stageName: scheduleActivation.stageName,
    stageStart: scheduleActivation.start,
    stageEnd: scheduleActivation.end,
    rangeName: 'Undangan pembuktian kualifikasi',
    rangeStart: invitation.start,
    rangeEnd: invitation.end,
  });
  const invitationEvidence = await evaluationPage.sendVerificationInvitation(
    evaluationUrl,
    providerQuery,
    invitation
  );
  const evidence = await evaluationPage.confirmVmsVerification(
    evaluationUrl,
    providerQuery
  );
  const proofChecklistEvidence = await evaluationPage.completeQualificationProof(
    evaluationUrl,
    providerQuery
  );
  const proofEvidence = await evaluationPage.readQualificationProofState(
    evaluationUrl,
    providerQuery
  );
  expect(invitationEvidence.sent).toBeTruthy();
  expect(invitationEvidence.persisted).toBeTruthy();
  expect(evidence.persisted).toBeTruthy();
  expect(proofChecklistEvidence.persisted).toBeTruthy();
  expect(proofEvidence.persisted).toBeTruthy();
  expect(proofEvidence.vmsResult).toBe(flow7Data.vmsResult);

  if (isFlow7ProofUnchanged(manifest, {
    provider: providerQuery,
    schedule: scheduleActivation,
    invitation: invitationEvidence,
    chronology: invitationChronology,
    checklist: proofChecklistEvidence,
    proof: proofEvidence,
  })) {
    return;
  }

  const targetStatus = manifest.status === 'FLOW6_SUBMISSION_COMPLETED'
    ? 'FLOW7_QUALIFICATION_PROVEN'
    : manifest.status;
  transitionPackageManifest(manifestPath, {
    from: manifest.status,
    to: targetStatus,
    expectedRevision: manifest.revision,
    actor: 'Pokja 1',
    reason: 'Undangan, konfirmasi VMS, dan hasil pembuktian tervalidasi ulang.',
    updates: {
      ...buildPackageStageScheduleEvidence('flow7', scheduleActivation),
      flow7Provider: providerQuery,
      flow7ProofTime: scheduleActivation.appliedSessionTime,
      flow7VmsResult: proofEvidence.vmsResult,
      flow7ProofChecklistEvidence: proofChecklistEvidence,
      flow7ProofEvidence: proofEvidence,
      flow7VmsVerificationUrl: evidence.vmsVerificationUrl,
      flow7ConfirmationUrl: evidence.confirmationUrl,
      flow7Invitation: invitationEvidence,
      flow7InvitationChronology: invitationChronology,
      flow7ConfirmedAt: new Date().toISOString(),
    },
  });
  await runOptionalPostalEmailValidation({
    manifestPath,
    stages: ['flow7'],
    fallbackPpkUsername: process.env.SPSE_PPK_USERNAME || null,
  });
});
