/* eslint-disable playwright/no-conditional-expect */
import path from 'node:path';
import fs from 'node:fs';
import { test, expect } from '../../fixtures/base.fixture.js';
import { OapPpLoginPage } from '../../pom/auth/oap-pp-login.page.js';
import { OapPpEvaluationPage } from '../../pom/paket/oap-pp-evaluation.page.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { activatePackageStageSession, buildPackageStageScheduleEvidence } from '../../utils/package-stage-session.js';
import { readPackageManifest, transitionPackageManifest } from '../../utils/package-manifest.js';
import { resolveFlow9Provider } from '../../utils/flow9-integrity.js';

test('OAP PP: penetapan pemenang dengan satu persetujuan PP', { tag: ['@QA-T1', '@e2e'] }, async ({ page, spseBaseUrl }) => {
  test.skip(process.env.SPSE_OAP_PP_E2E !== 'true', 'Opt-in E2E PP.');
  test.setTimeout(600000);
  const file = path.resolve(process.env.SPSE_PACKAGE_MANIFEST);
  const manifest = readPackageManifest(file, { allowedStatuses: ['FLOW8_NEGOTIATION_COMPLETED', 'FLOW9_WINNER_SET'] });
  expect(manifest.selectionOfficerType).toBe('PP');
  const provider = resolveFlow9Provider(manifest, process.env.SPSE_PROVIDER_DISPLAY_NAME);
  const active = await new OapPpLoginPage(page).loginActor(loadActorConfig('procurementOfficer'), spseBaseUrl);
  const schedule = await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(active),
    sessionNumber: process.env.SPSE_TRAINING_SESSION_ID,
    packageId: manifest.procurementPackageId,
    stageName: 'Penetapan Pemenang'
  });
  const evaluation = new OapPpEvaluationPage(active);
  const url = await evaluation.open(manifest);
  let state = await evaluation.readWinnerState(url, provider);
  let selection;
  if (!state.winnerCandidateSelected) {
    await evaluation.openWinnerSelection(url, provider);
    selection = await evaluation.setWinner(provider, 1);
  }
  state = await evaluation.readWinnerState(url, provider);
  let persisted;
  if (!state.approvalLinkVisible && state.approvals.length === 0) {
    expect(state.winnerCandidateSelected).toBe(true);
    const proofPath = path.join(process.env.SPSE_OAP_PP_RUN_DIR, 'pp-winner-submission.json');
    if (selection?.response) fs.writeFileSync(proofPath, JSON.stringify(selection.response, null, 2));
    const submission = JSON.parse(fs.readFileSync(proofPath));
    expect(submission.method).toBe('POST');
    expect(submission.status).toBeGreaterThanOrEqual(200);
    expect(submission.status).toBeLessThan(400);
    expect(new URL(submission.url).pathname).toBe(`/spse/evaluasinontender/${manifest.procurementPackageId}/submit_penetapan`);
    await activatePackageStageSession({
      sessionPage: new TrainingSessionPage(active),
      sessionNumber: process.env.SPSE_TRAINING_SESSION_ID,
      packageId: manifest.procurementPackageId,
      stageName: 'Pengumuman Pemenang'
    });
    const announcement = await evaluation.validateWinnerAnnouncement(manifest, provider);
    expect(announcement.published).toBe(true);
    state = await evaluation.readWinnerState(url, provider);
    expect(state.winnerCandidateSelected).toBe(true);
    persisted = {
      ...state,
      approvalMode: 'PP_DIRECT_DETERMINATION',
      directSubmission: submission,
      performedBy: manifest.assignedOfficer,
      performedWorkUnit: manifest.assignedWorkUnit,
      winnerAnnouncement: announcement,
      allApprovalsApproved: true,
      approvalRequired: false,
      persisted: true
    };
  } else {
    if (!state.persisted) await evaluation.approveWinner(url);
    persisted = await evaluation.validateWinnerPersisted(url, provider);
  }
  transitionPackageManifest(file, {
    from: manifest.status,
    to: 'FLOW9_WINNER_SET',
    expectedRevision: manifest.revision,
    actor: process.env.SPSE_PP_DISPLAY_NAME,
    reason: 'Pemenang dan satu persetujuan PP terverifikasi pada halaman server.',
    updates: {
      ...buildPackageStageScheduleEvidence('flow9', schedule),
      flow9Provider: provider,
      flow9WinnerOrder: 1,
      flow9WinnerUrl: url,
      flow9Evidence: {
        ...selection,
        persisted,
        approvals: persisted.approvals,
        winnerSet: true
      },
      flow9CompletedAt: new Date().toISOString()
    }
  });
});
