import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { SelectionOfficerLoginPage as PokjaLoginPage } from '../../pom/auth/selection-officer-login.page.js';
import { EvaluationPage } from '../../pom/paket/evaluation.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { FlowScheduleCoordinator } from '../../pom/training/flow-schedule.coordinator.js';
import { flow10Data } from '../../fixtures/data/flow10.data.js';
import {
  readPackageManifest,
  updatePackageManifest,
} from '../../utils/package-manifest.js';
import { getStatusesAtOrBeyond } from '../../utils/nine-stage-runner-gates.js';
import {
  isWinnerAnnouncementUnchanged,
  resolveFlow10Winner,
} from '../../utils/flow10-integrity.js';

test('Flow 10 mengaktifkan dan memvalidasi tahap Pengumuman Pemenang', { tag: ['@QA-T1', '@feature:flow10'], }, async ({ page, spseBaseUrl }) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, {
    allowedStatuses: getStatusesAtOrBeyond('FLOW9_WINNER_SET'),
    requiredFields: [
      'procurementPackageId',
      'acceptedByProvider',
      'flow7Provider',
      'flow8Provider',
      'flow9Provider',
    ],
  });
  const winner = resolveFlow10Winner(manifest);

  const loginPage = new PokjaLoginPage(page);
  const activePage = await loginPage.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  const coordinator = new FlowScheduleCoordinator(
    new TrainingSessionPage(activePage)
  );
  const scheduleEvidence = await coordinator.activateStage({
    flowNumber: 10,
    stageKey: 'winnerAnnouncement',
    sessionNumber: flow10Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    timeOverride: flow10Data.announcementTime,
  });
  const announcementEvidence = await new EvaluationPage(
    activePage
  ).validateWinnerAnnouncement(manifest, winner);

  const latestManifest = readPackageManifest(manifestPath);
  if (!isWinnerAnnouncementUnchanged(latestManifest, {
    schedule: scheduleEvidence,
    evidence: announcementEvidence,
  })) {
    updatePackageManifest(manifestPath, {
      flow10WinnerAnnouncementSchedule: scheduleEvidence,
      flow10WinnerAnnouncementEvidence: announcementEvidence,
      flow10WinnerAnnouncementValidatedAt: new Date().toISOString(),
    }, {
      expectedRevision: latestManifest.revision,
      actor: 'flow10-winner-announcement-schedule.spec',
      reason: 'Pengumuman pemenang dan kronologi jadwal tervalidasi',
    });
  }

  expect(scheduleEvidence.stageNumber).toBe(7);
  expect(scheduleEvidence.timeSource).toBe(
    flow10Data.announcementTime
      ? 'explicit_override'
      : 'package_schedule'
  );
  expect(announcementEvidence.published).toBeTruthy();
});
