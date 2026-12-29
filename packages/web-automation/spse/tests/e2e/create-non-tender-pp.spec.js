import { test, expect } from '../../fixtures/base.fixture.js';
import { writePackageManifest } from '../../utils/package-manifest.js';
import {
  assertPpPrivateSession,
  assertPpStagingUrl,
  buildPpSchedule,
  buildPpSetupTime,
  ensurePpStagingLanding,
} from '../../utils/pp-workflow.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test.describe('Flow 1 Khusus PP', () => {
  test('PPK Dinas Kesehatan membuat Pengadaan Langsung untuk Pejabat Pengadaan', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
    spseBaseUrl,
    userPPKPP,
    nonTenderPPData,
    loginPage,
    nonTenderPage,
    formPaketPage,
  }, testInfo) => {
    test.setTimeout(300000);
    assertPpStagingUrl(spseBaseUrl);
    const plannedSchedule = buildPpSchedule();
    const expectedHps = nonTenderPPData.package.kbkiItems.reduce(
      (total, item) => total + Number(item.harga), 0
    );
    if (!userPPKPP.username || !userPPKPP.password) {
      throw new Error(
        'Credential PPK canonical SPSE wajib dikonfigurasi.'
      );
    }

    await loginPage.login(
      userPPKPP.username,
      userPPKPP.password,
      spseBaseUrl,
      {
        organization: nonTenderPPData.selection.loginOrganization,
        workUnit: nonTenderPPData.selection.loginWorkUnit,
      }
    );
    await ensurePpStagingLanding(loginPage.page);
    expect(await loginPage.isAuthenticated(loginPage.page)).toBe(true);
    const sessionNumber = assertPpPrivateSession(
      process.env.SPSE_TRAINING_SESSION || 34
    );
    await new TrainingSessionPage(loginPage.page).activateAndSetTime(
      sessionNumber,
      process.env.SPSE_PP_SETUP_TIME || buildPpSetupTime(),
      {
        stageName: 'persiapan paket Pengadaan Langsung PP',
        returnUrl: loginPage.page.url(),
      }
    );
    await nonTenderPage.navigateToBuatPaket(
      userPPKPP.username,
      userPPKPP.password,
      {
        baseUrl: spseBaseUrl,
        organization: nonTenderPPData.selection.loginOrganization,
        workUnit: nonTenderPPData.selection.loginWorkUnit,
      }
    );
    assertPpStagingUrl(nonTenderPage.getActivePage().url());
    await nonTenderPage.selectSatkerAndMetode(nonTenderPPData.selection);
    const selectedRup = await nonTenderPage.selectRencanaAndCreatePaket({
      rupName: nonTenderPPData.selection.rupName,
      rupIndex: nonTenderPPData.selection.rupIndex,
      metodeLabel: nonTenderPPData.selection.metodeLabel,
      plannedHps: expectedHps,
    });

    const packageName = nonTenderPPData.package.createName(selectedRup);
    assertPpStagingUrl(formPaketPage.getActivePage().url());
    await formPaketPage.fillNamaPaket(packageName);
    assertPpStagingUrl(formPaketPage.getActivePage().url());
    const hpsEvidence = await formPaketPage.fillRincianHPSAndKBKI(
      nonTenderPPData.package.kbkiItems
    );
    expect(hpsEvidence.expectedTotal).toBe(expectedHps);
    expect(hpsEvidence.persistedAfterReload).toBe(true);
    assertPpStagingUrl(formPaketPage.getActivePage().url());
    await formPaketPage.uploadDokumenLampiran(
      nonTenderPPData.documents.preparation
    );
    const preparationPackageId = formPaketPage.getActivePage().url()
      .match(/paketnontender\/([^/?]+)/)?.[1];
    if (!preparationPackageId) {
      throw new Error(
        `ID paket PP tidak ditemukan sebelum upload Data Dukung HPS: ${formPaketPage.getActivePage().url()}`
      );
    }
    await formPaketPage.uploadDataDukungHps(
      preparationPackageId,
      nonTenderPPData.documents.supportingHps
    );
    assertPpStagingUrl(formPaketPage.getActivePage().url());
    const submission = await formPaketPage.selectPejabatAndSubmit(
      nonTenderPPData.documents.notaDinasPpk,
      {
        procurementOfficerName: process.env.SPSE_PP_DISPLAY_NAME?.trim()
        || 'SPSE TEST PP - Pokja Pemilihan'
      }
    );

    expect(submission.assignedRole).toBe('Pejabat Pengadaan');
    expect(submission.status).toBe('SENT_TO_PROCUREMENT_OFFICER');

    const activePage = formPaketPage.getActivePage();
    await expect(activePage.getByText(
      'Data paket telah tersimpan',
      { exact: true }
    )).toBeVisible();

    const manifest = {
      runId: submission.packageId,
      packageId: submission.packageId,
      packageName,
      packageUrl: submission.packageUrl,
      packageType: 'Non-Tender',
      flowName: 'Flow 1 Khusus PP',
      metodePemilihan: nonTenderPPData.selection.metodeLabel,
      jenisPengadaan: nonTenderPPData.selection.jenisPengadaanLabel,
      satker: nonTenderPPData.selection.satkerQuery,
      rupName: selectedRup.nama,
      rupMethod: selectedRup.metodeLabel,
      rupPagu: selectedRup.pagu,
      hps: expectedHps,
      flow1HpsEvidence: hpsEvidence,
      // Planned only: approval must save and independently reload this schedule.
      ppSchedulePlan: {
        timeZone: 'Asia/Jakarta',
        evaluationDate: plannedSchedule[2].start.toLocaleDateString('en-CA'),
        stages: plannedSchedule.map(({
          stageName, start, end
        }) => ({
          stageName,
          startDate: start.toLocaleDateString('en-CA'),
          endDate: end.toLocaleDateString('en-CA'),
          startTime: '08:00',
          endTime: '16:00',
        })),
        persisted: false,
      },
      assignedOfficer: submission.assignedOfficer,
      requiresKbki: nonTenderPPData.package.requiresKbki,
      assignedRole: submission.assignedRole,
      status: submission.status,
      createdAt: new Date().toISOString(),
      trainingSession: sessionNumber,
    };
    const manifestPath = writePackageManifest(
      manifest,
      process.env.SPSE_OUTPUT_PACKAGE_MANIFEST
    );
    await testInfo.attach('package-manifest', {
      body: JSON.stringify(manifest, null, 2),
      contentType: 'application/json',
    });
    testInfo.annotations.push({
      type: 'package-manifest',
      description: manifestPath,
    });
  });
});
