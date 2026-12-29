import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { SelectionOfficerLoginPage as PokjaLoginPage } from '../../pom/auth/selection-officer-login.page.js';
import { EvaluationPage } from '../../pom/paket/evaluation.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { FlowScheduleCoordinator } from '../../pom/training/flow-schedule.coordinator.js';
import { flow7Data } from '../../fixtures/data/flow7.data.js';
import {
  REQUIRED_EVALUATION_SECTION_KEYS,
  assertEvaluationCompleted,
} from '../../utils/evaluation-completion.js';
import {
  readPackageManifest,
  transitionPackageManifest,
} from '../../utils/package-manifest.js';
import {
  getFlow7ResumableStatuses,
  resolveFlow7Provider,
} from '../../utils/flow7-integrity.js';
import { isFlow7EvaluationUnchanged } from '../../utils/flow7-idempotency.js';

test('Flow 7 mengaktifkan dan memvalidasi tahap Evaluasi', { tag: ['@QA-T1', '@feature:flow7'], }, async ({ page, spseBaseUrl }) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, {
    allowedStatuses: getFlow7ResumableStatuses(),
    requiredFields: ['procurementPackageId', 'acceptedByProvider'],
  });
  const providerQuery = resolveFlow7Provider(
    manifest,
    flow7Data.providerQuery
  );

  const loginPage = new PokjaLoginPage(page);
  const activePage = await loginPage.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  const coordinator = new FlowScheduleCoordinator(
    new TrainingSessionPage(activePage)
  );
  const scheduleEvidence = await coordinator.activateStage({
    flowNumber: 7,
    stageKey: 'evaluation',
    sessionNumber: flow7Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    timeOverride: flow7Data.evaluationTime,
  });
  const evaluationPage = new EvaluationPage(activePage);
  const evaluationUrl = await evaluationPage.open(manifest);
  const evaluationEvidence = await evaluationPage
    .evaluateAllRequirementsAsPassed(providerQuery);

  const expectedTimeSource = flow7Data.evaluationTime === undefined
    ? 'package_schedule'
    : 'explicit_override';
  expect(scheduleEvidence.stageNumber).toBe(3);
  expect(scheduleEvidence.stageKey).toBe('evaluation');
  expect(scheduleEvidence.packageId).toBe(manifest.procurementPackageId);
  expect(scheduleEvidence.timeSource).toBe(expectedTimeSource);
  expect(scheduleEvidence.appliedSessionTime).toBe(
    flow7Data.evaluationTime ?? scheduleEvidence.derivedSessionTime
  );
  expect(evaluationEvidence.completed).toBe(true);
  expect(evaluationEvidence.sections.map(({ key }) => key)).toEqual(
    REQUIRED_EVALUATION_SECTION_KEYS
  );
  expect(() => assertEvaluationCompleted(evaluationEvidence.sections))
    .not.toThrow();

  if (isFlow7EvaluationUnchanged(manifest, {
    provider: providerQuery,
    schedule: scheduleEvidence,
    evidence: evaluationEvidence,
  })) {
    return;
  }
  transitionPackageManifest(manifestPath, {
    from: manifest.status,
    to: manifest.status,
    expectedRevision: manifest.revision,
    actor: 'Pokja 1',
    reason: 'Empat bagian Evaluasi Flow 7 tervalidasi setelah reload.',
    updates: {
      flow7EvaluationProvider: providerQuery,
      flow7EvaluationSchedule: scheduleEvidence,
      flow7EvaluationUrl: evaluationUrl,
      flow7EvaluationEvidence: evaluationEvidence,
      flow7EvaluationValidatedAt: new Date().toISOString(),
    },
  });
});
