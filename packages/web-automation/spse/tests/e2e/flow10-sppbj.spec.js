import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { SppbjPage } from '../../pom/paket/sppbj.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow10Data } from '../../fixtures/data/flow10.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import {
  readPackageManifest,
  transitionPackageManifest,
} from '../../utils/package-manifest.js';
import {
  assertSppbjPersistence,
  isFlow10SppbjUnchanged,
  resolveFlow10SppbjData,
  resolveFlow10Winner,
} from '../../utils/flow10-integrity.js';

test('Flow 10 SPPBJ oleh PPK', { tag: ['@QA-T1', '@feature:flow10', '@e2e'], }, async ({
  page,
  spseBaseUrl,
  userPPK,
}) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, {
    allowedStatuses: ['FLOW9_WINNER_SET', 'FLOW10_SPPBJ_COMPLETED'],
    requiredFields: [
      'procurementPackageId',
      'acceptedByProvider',
      'flow7Provider',
      'flow8Provider',
      'flow9Provider',
      'flow10WinnerAnnouncementValidatedAt',
    ],
  });
  resolveFlow10Winner(manifest);
  if (manifest.flow10WinnerAnnouncementEvidence?.published !== true
    || manifest.flow10WinnerAnnouncementSchedule?.chronology
      ?.nonOverlapping !== true) {
    throw new Error(
      'SPPBJ membutuhkan Pengumuman Pemenang dan kronologi jadwal yang valid.'
    );
  }

  const loginPage = new LoginPage(page);
  const activePage = await loginPage.login(
    process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
    process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
    spseBaseUrl,
    { organization: flow10Data.ppkOrganization, }
  );
  const sessionPage = new TrainingSessionPage(activePage);
  const scheduleActivation = await activatePackageStageSession({
    sessionPage,
    sessionNumber: flow10Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow10Data.stageName,
    timeOverride: flow10Data.sppbjTime,
  });
  const sppbjData = resolveFlow10SppbjData(
    manifest,
    flow10Data,
    scheduleActivation
  );
  const sppbjPage = new SppbjPage(activePage);
  const existingSppbj = await sppbjPage.findExisting(
    manifest,
    sppbjData
  );
  let evidence = existingSppbj;
  if (!evidence) {
    await sppbjPage.open(manifest);
    await sppbjPage.fillForm(sppbjData);
    evidence = await sppbjPage.save();
  }
  assertSppbjPersistence(evidence, sppbjData);
  expect(evidence.saved).toBeTruthy();
  expect(evidence.flow10SppbjId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/i);

  const updates = {
    ...buildPackageStageScheduleEvidence('flow10', scheduleActivation),
    // Alias lama dipertahankan agar consumer manifest yang ada tetap bekerja.
    flow10SppbjTime: scheduleActivation.appliedSessionTime,
    flow10SppbjNumber: sppbjData.sppbjNumber,
    flow10SppbjId: evidence.flow10SppbjId,
    flow10SavedVerified: true,
    flow10SavedUrl: evidence.savedUrl,
    flow10Evidence: evidence,
    flow10CompletedAt: new Date().toISOString(),
  };
  const latestManifest = readPackageManifest(manifestPath);
  if (isFlow10SppbjUnchanged(latestManifest, {
    procurementPackageId: manifest.procurementPackageId,
    data: sppbjData,
    evidence,
  })) {
    if (latestManifest.revision !== manifest.revision) {
      throw new Error(
        'Revision manifest berubah selama validasi idempotent Flow 10.'
      );
    }
  } else if (latestManifest.status === 'FLOW9_WINNER_SET') {
    transitionPackageManifest(manifestPath, {
      from: 'FLOW9_WINNER_SET',
      to: 'FLOW10_SPPBJ_COMPLETED',
      expectedRevision: latestManifest.revision,
      updates,
      actor: 'flow10-sppbj.spec',
      reason: 'SPPBJ dan seluruh field persisten tervalidasi dari server',
    });
  } else {
    throw new Error(
      'Manifest Flow 10 sudah selesai tetapi evidence SPPBJ berbeda dari server.'
    );
  }
});
