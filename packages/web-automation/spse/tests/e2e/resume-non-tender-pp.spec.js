import { test, expect } from '../../fixtures/base.fixture.js';
import { writePackageManifest } from '../../utils/package-manifest.js';
import {
  assertPpPrivateSession,
  buildPpSetupTime,
  ensurePpStagingLanding,
} from '../../utils/pp-workflow.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('PPK melanjutkan draft Flow 1 dan menugaskan Pejabat Pengadaan', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
  spseBaseUrl,
  userPPKPP,
  nonTenderPPData,
  loginPage,
  formPaketPage,
}) => {
  test.setTimeout(300000);
  const packageId = process.env.SPSE_PP_DRAFT_PACKAGE_ID?.trim();
  if (!packageId || !/^[A-Z0-9]+$/i.test(packageId)) {
    throw new Error('SPSE_PP_DRAFT_PACKAGE_ID wajib berupa ID draft yang valid.');
  }

  await loginPage.login(userPPKPP.username, userPPKPP.password, spseBaseUrl, {
    organization: nonTenderPPData.selection.loginOrganization,
    workUnit: nonTenderPPData.selection.loginWorkUnit,
  });
  await ensurePpStagingLanding(loginPage.page);
  const sessionNumber = assertPpPrivateSession(
    process.env.SPSE_TRAINING_SESSION || 34
  );
  await new TrainingSessionPage(loginPage.page).activateAndSetTime(
    sessionNumber,
    process.env.SPSE_PP_SETUP_TIME || buildPpSetupTime(),
    {
      stageName: 'resume draft paket Pengadaan Langsung PP',
      returnUrl: loginPage.page.url(),
    }
  );

  await loginPage.page.goto(
    `${new URL(spseBaseUrl).origin}/spse/paketnontender/${packageId}/edit?step=3`,
    {
      waitUntil: 'domcontentloaded',
      timeout: 60000
    }
  );
  const officerName = process.env.SPSE_PP_DISPLAY_NAME?.trim()
    || 'SPSE TEST PP - Pokja Pemilihan';
  const persistedOfficer = loginPage.page.getByText(
    officerName, { exact: true }
  );
  const persistedEmail = loginPage.page.getByText(
    'Sudah dikirim', { exact: false }
  ).first();
  const alreadySubmitted = await persistedOfficer.isVisible()
    && await persistedEmail.isVisible();
  const expectedStep = alreadySubmitted ? 'Sudah dikirim' : 'Pilih Pejabat Pengadaan';
  await expect(loginPage.page.getByText(
    expectedStep, { exact: !alreadySubmitted }
  ).first()).toBeVisible();

  const packageName = (await loginPage.page.locator('tr').filter({ has: loginPage.page.getByText('Nama Non Tender', { exact: true }), }).locator('td').last().innerText().catch(() => ''))
    .replace(/\s+/g, ' ').trim()
    || `[QA] [Automation] [Pengadaan Langsung] ${packageId}`;

  const submission = alreadySubmitted
    ? {
      packageId,
      packageUrl: loginPage.page.url(),
      assignedRole: 'Pejabat Pengadaan',
      assignedOfficer: officerName,
      status: 'SENT_TO_PROCUREMENT_OFFICER',
    }
    : await formPaketPage.selectPejabatAndSubmit(
      nonTenderPPData.documents.notaDinasPpk,
      { procurementOfficerName: officerName }
    );
  expect(submission.packageId).toBe(packageId);
  expect(submission.assignedRole).toBe('Pejabat Pengadaan');
  expect(submission.status).toBe('SENT_TO_PROCUREMENT_OFFICER');
  await expect(loginPage.page.getByText(
    'Sudah dikirim', { exact: false }
  ).first()).toBeVisible();

  writePackageManifest({
    runId: packageId,
    packageId,
    packageName,
    packageUrl: submission.packageUrl,
    packageType: 'Non-Tender',
    flowName: 'Flow 1 Khusus PP (resume draft)',
    metodePemilihan: 'Pengadaan Langsung',
    jenisPengadaan: 'Pengadaan Barang',
    satker: nonTenderPPData.selection.satkerQuery,
    assignedOfficer: submission.assignedOfficer,
    requiresKbki: nonTenderPPData.package.requiresKbki,
    assignedRole: submission.assignedRole,
    status: submission.status,
    createdAt: new Date().toISOString(),
    trainingSession: sessionNumber,
  }, process.env.SPSE_OUTPUT_PACKAGE_MANIFEST);
});
