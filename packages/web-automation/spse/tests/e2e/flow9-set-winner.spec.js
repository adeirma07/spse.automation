import path from 'path';
import { createActorEvidenceContext, closeActorEvidenceContext } from '../../utils/actor-video-evidence.js';
import { test, expect } from '../../fixtures/base.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { EvaluationPage } from '../../pom/paket/evaluation.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow9Data } from '../../fixtures/data/flow9.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import {
  readPackageManifest,
  transitionPackageManifest,
  updatePackageManifest,
} from '../../utils/package-manifest.js';
import { assertEvaluationStageCapabilities } from '../../utils/evaluation-stage-capabilities.js';
import {
  assertFlow9Evidence,
  isFlow9Unchanged,
  resolveFlow9Approvers,
  resolveFlow9Provider,
} from '../../utils/flow9-integrity.js';

test('Flow 9 Penetapan Pemenang oleh Pokja', { tag: ['@QA-T1', '@feature:flow9', '@e2e'], }, async ({
  browser, page, spseBaseUrl
}, testInfo) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, {
    allowedStatuses: ['FLOW8_NEGOTIATION_COMPLETED', 'FLOW9_WINNER_SET'],
    requiredFields: [
      'procurementPackageId',
      'acceptedByProvider',
      'flow7Provider',
      'flow8Provider',
    ],
  });
  const providerQuery = resolveFlow9Provider(
    manifest,
    flow9Data.providerQuery
  );
  const approvers = resolveFlow9Approvers(
    process.env,
    flow9Data.approverIndexes
  );

  const loginPage = new PokjaLoginPage(page);
  const activePage = await loginPage.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  activePage.on('dialog', async (dialog) => {
    await dialog.accept().catch(() => null);
  });
  const sessionPage = new TrainingSessionPage(activePage);
  const scheduleActivation = await activatePackageStageSession({
    sessionPage,
    sessionNumber: flow9Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow9Data.stageName,
    timeOverride: flow9Data.winnerTime,
  });
  const packagePage = new PokjaApprovalPage(activePage);
  await packagePage.openAssignedPackage(manifest);
  const evaluationPage = new EvaluationPage(activePage);
  const evaluationUrl = await evaluationPage.open(manifest);
  const currentWinnerState = await evaluationPage.readWinnerState(
    evaluationUrl,
    providerQuery
  );
  let selectionEvidence;
  let capabilityEvidence = manifest.flow9CapabilityEvidence;
  if (currentWinnerState.persisted) {
    selectionEvidence = {
      bodyText: currentWinnerState.bodyText,
      url: currentWinnerState.evaluationUrl,
      persisted: currentWinnerState,
      response: null,
      alreadyPersisted: true,
      winnerSet: true,
    };
  } else if (
    currentWinnerState.approvalRequired
    || currentWinnerState.winnerCandidateSelected
  ) {
    if (!currentWinnerState.winnerCandidateSelected && !capabilityEvidence) {
      await evaluationPage.openWinnerSelection(evaluationUrl, providerQuery);
      capabilityEvidence = await evaluationPage
        .inspectCurrentStageCapabilities('winnerSelection');
    }
    selectionEvidence = {
      bodyText: currentWinnerState.bodyText,
      url: currentWinnerState.evaluationUrl,
      persisted: currentWinnerState,
      response: null,
      alreadyPersisted: true,
      approvalRequired: true,
      winnerSet: false,
    };
  } else {
    await evaluationPage.openWinnerSelection(
      evaluationUrl,
      providerQuery
    );
    capabilityEvidence = await evaluationPage
      .inspectCurrentStageCapabilities('winnerSelection');
    assertEvaluationStageCapabilities(capabilityEvidence);
    selectionEvidence = await evaluationPage.setWinner(
      providerQuery,
      flow9Data.winnerOrder
    );
    selectionEvidence.capabilityEvidence = capabilityEvidence;
  }
  if (capabilityEvidence) {
    assertEvaluationStageCapabilities(capabilityEvidence);
  }

  const approvalEvidence = [];
  if (!selectionEvidence.winnerSet && !selectionEvidence.approvalRequired) {
    throw new Error(
      'Pemenang belum final, tetapi halaman Persetujuan tidak tersedia.'
    );
  }
  for (const approver of approvers) {
    let approvalContext = null;
    let approvalPage = activePage;
    if (approver.index !== 1) {
      approvalContext = await createActorEvidenceContext(browser, testInfo, `winner-pokja-${approver.index}`, {
        ignoreHTTPSErrors: true,
        timezoneId: 'Asia/Jakarta',
      });
      approvalContext.on('page', (contextPage) => {
        contextPage.on('dialog', async (dialog) => {
          await dialog.accept().catch(() => null);
        });
      });
      approvalPage = await approvalContext.newPage();
    }
    try {
      if (approver.index !== 1) {
        approvalPage = await new PokjaLoginPage(approvalPage).login({
          username: approver.username,
          password: approver.password,
        }, spseBaseUrl);
        approvalPage.on('dialog', async (dialog) => {
          await dialog.accept().catch(() => null);
        });
        await activatePackageStageSession({
          sessionPage: new TrainingSessionPage(approvalPage),
          sessionNumber: flow9Data.sessionNumber,
          packageId: manifest.procurementPackageId,
          stageName: flow9Data.stageName,
          timeOverride: flow9Data.winnerTime,
        });
      }
      const approverPage = new EvaluationPage(approvalPage);
      if (new URL(spseBaseUrl).hostname === 'pengadaan-preproduction.eproc.dev') {
        approverPage.winnerActorUsername = approver.username;
        approverPage.currentWinnerApprovalId = readPackageManifest(manifestPath)
          .flow9ApprovalIdentities?.[approver.username];
      }
      const result = await approverPage.approveWinner(evaluationUrl);
      approvalEvidence.push(result);
      if (result.approvalId && !readPackageManifest(manifestPath)
        .flow9ApprovalIdentities?.[approver.username]) {
        const current = readPackageManifest(manifestPath);
        updatePackageManifest(manifestPath, {
          flow9ApprovalIdentities: {
            ...current.flow9ApprovalIdentities,
            [approver.username]: result.approvalId,
          },
        }, { expectedRevision: current.revision });
      }
    } finally {
      if (approvalContext) await closeActorEvidenceContext(approvalContext, testInfo);
    }
  }

  const approvalActors = approvalEvidence.map(({ approvalId, actorName, }) => approvalId || actorName);
  const finalWinnerState = await evaluationPage.validateWinnerPersisted(
    evaluationUrl,
    providerQuery,
    approvalActors
  );
  const evidence = {
    ...selectionEvidence,
    bodyText: finalWinnerState.bodyText,
    url: finalWinnerState.evaluationUrl,
    persisted: finalWinnerState,
    approvals: approvalEvidence,
    winnerSet: true,
  };
  assertFlow9Evidence({
    provider: providerQuery,
    winnerOrder: flow9Data.winnerOrder,
    capabilityEvidence,
    winnerState: finalWinnerState,
    approvalActors,
  });

  const updates = {
    ...buildPackageStageScheduleEvidence('flow9', scheduleActivation),
    flow9Provider: providerQuery,
    // Alias lama dipertahankan agar consumer manifest yang ada tetap bekerja.
    flow9WinnerTime: scheduleActivation.appliedSessionTime,
    flow9WinnerOrder: flow9Data.winnerOrder,
    flow9WinnerUrl: evidence.url,
    flow9Evidence: evidence,
    flow9CapabilityEvidence: capabilityEvidence,
    flow9CompletedAt: new Date().toISOString(),
  };
  const latestManifest = readPackageManifest(manifestPath);
  const currentEvidence = {
    procurementPackageId: manifest.procurementPackageId,
    provider: providerQuery,
    winnerOrder: flow9Data.winnerOrder,
    capabilityEvidence,
    winnerState: finalWinnerState,
    approvalActors,
  };
  if (isFlow9Unchanged(latestManifest, currentEvidence)) {
    if (latestManifest.revision !== manifest.revision) {
      throw new Error(
        'Revision manifest berubah selama validasi idempotent Flow 9.'
      );
    }
  } else if (latestManifest.status === 'FLOW8_NEGOTIATION_COMPLETED') {
    transitionPackageManifest(manifestPath, {
      from: 'FLOW8_NEGOTIATION_COMPLETED',
      to: 'FLOW9_WINNER_SET',
      expectedRevision: latestManifest.revision,
      updates,
      actor: 'flow9-set-winner.spec',
      reason: 'Pemenang dan tiga persetujuan Pokja tervalidasi dari server',
    });
  } else {
    throw new Error(
      'Manifest Flow 9 sudah selesai tetapi evidence server berbeda dari '
      + 'manifest; update otomatis dibatalkan.'
    );
  }
  expect(evidence.winnerSet).toBeTruthy();
});
