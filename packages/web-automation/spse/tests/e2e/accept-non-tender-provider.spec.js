import { test, expect } from '../../fixtures/workflow.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  PACKAGE_STATUS,
  transitionPackageManifest,
  updatePackageManifest,
} from '../../utils/package-manifest.js';

const FLOW4_COMPATIBLE_STATUSES = [
  PACKAGE_STATUS.POKJA_APPROVED,
  PACKAGE_STATUS.PP_APPROVED,
  PACKAGE_STATUS.ACCEPTED_BY_PROVIDER,
  PACKAGE_STATUS.FLOW5_PROVIDER_QUESTIONS_SENT,
  PACKAGE_STATUS.FLOW5_EXPLANATION_COMPLETED,
  PACKAGE_STATUS.FLOW6_QUALIFICATION_SENT,
  PACKAGE_STATUS.FLOW6_OFFER_LETTER_SENT,
  PACKAGE_STATUS.FLOW6_TECHNICAL_SENT,
  PACKAGE_STATUS.FLOW6_PRICE_SAVED,
  PACKAGE_STATUS.FLOW6_SUBMISSION_COMPLETED,
];

test.describe('Flow 4 penerimaan paket Non-Tender oleh Penyedia', () => {
  test('Penyedia menyetujui Pakta Integritas dan menerima paket', { tag: ['@QA-T1', '@feature:flow4', '@e2e'], }, async ({
    page,
    spseBaseUrl,
    packageManifest,
    providerActor,
    flow4Scenario,
  }) => {
    test.setTimeout(300000);
    const { manifest, manifestPath } = packageManifest;
    expect(FLOW4_COMPATIBLE_STATUSES).toContain(manifest.status);

    const loginPage = new ProviderLoginPage(page);
    const activePage = await loginPage.login(
      providerActor,
      spseBaseUrl
    );
    const packagePage = new ProviderPackagePage(activePage);
    const verifyAccepted = process.env.SPSE_FLOW4_VERIFY_ACCEPTED === 'true';
    const reconcileAccepted = process.env.SPSE_FLOW4_RECONCILE_ACCEPTED === 'true'
      && manifest.status === PACKAGE_STATUS.ACCEPTED_BY_PROVIDER;
    const sessionPage = new TrainingSessionPage(activePage);
    // A package can be hidden from Paket Baru while the provider is still on
    // Sesi Default; align the known package clock before searching the list.
    let schedule = manifest.procurementPackageId
      ? await sessionPage.activateForPackageStage(flow4Scenario.sessionNumber,
        manifest.procurementPackageId, flow4Scenario.stageName)
      : null;
    let procurementPackageId;
    if (reconcileAccepted) {
      try {
        procurementPackageId = await packagePage.openAcceptedNonTenderPackageFromHome(manifest);
      } catch (error) {
        if (!/tidak ditemukan pada daftar Non Tender Penyedia/i.test(error.message)) {
          throw error;
        }
        procurementPackageId = await packagePage.openAvailableNonTenderPackage(manifest);
        if (!await packagePage.hasPendingAcceptanceAction()) {
          throw new Error(
            'Paket tidak ditemukan di Beranda, tetapi UI juga tidak menampilkan tindakan persetujuan; status Flow 4 perlu ditinjau manual.'
          );
        }
        await packagePage.acceptPackage();
      }
    } else {
      procurementPackageId = [PACKAGE_STATUS.POKJA_APPROVED, PACKAGE_STATUS.PP_APPROVED].includes(manifest.status) && !verifyAccepted
        ? await packagePage.openAvailableNonTenderPackage(manifest)
        : await packagePage.openAcceptedNonTenderPackageFromHome(manifest);
    }
    schedule ||= await sessionPage.activateForPackageStage(
      flow4Scenario.sessionNumber,
      procurementPackageId,
      flow4Scenario.stageName
    );
    if ([PACKAGE_STATUS.POKJA_APPROVED, PACKAGE_STATUS.PP_APPROVED].includes(manifest.status) && !verifyAccepted) {
      if (!manifest.procurementPackageId) {
        await packagePage.openAvailableNonTenderPackage({
          ...manifest,
          procurementPackageId,
        });
      }
      await packagePage.acceptPackage();
    }
    await packagePage.verifyPackageOnHome({
      ...manifest,
      procurementPackageId,
    });

    const updates = {
      acceptedByProvider: providerActor.displayName,
      acceptedByProviderAt: manifest.acceptedByProviderAt
        || new Date().toISOString(),
      providerHomeValidatedAt: new Date().toISOString(),
      flow4Session: schedule.sessionNumber,
      flow4ScheduleStage: schedule.stageName,
      flow4ScheduleStart: schedule.start,
      flow4ScheduleEnd: schedule.end,
      flow4SessionTime: schedule.sessionTime,
      flow4ScheduleAlignedAt: new Date().toISOString(),
      procurementPackageId,
    };
    if ([
      PACKAGE_STATUS.POKJA_APPROVED,
      PACKAGE_STATUS.PP_APPROVED,
      PACKAGE_STATUS.ACCEPTED_BY_PROVIDER,
    ].includes(manifest.status)) {
      transitionPackageManifest(manifestPath, {
        from: [
          PACKAGE_STATUS.POKJA_APPROVED,
          PACKAGE_STATUS.PP_APPROVED,
          PACKAGE_STATUS.ACCEPTED_BY_PROVIDER,
        ],
        to: PACKAGE_STATUS.ACCEPTED_BY_PROVIDER,
        expectedRevision: manifest.revision,
        actor: providerActor.displayName,
        reason: 'Penyedia menerima paket dan validasi Beranda berhasil.',
        updates,
      });
    } else {
      updatePackageManifest(manifestPath, updates);
    }
  });
});
