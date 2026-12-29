import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { PaymentPage } from '../../pom/paket/payment.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow14Data } from '../../fixtures/data/flow14.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

export async function runPayment({
  page,
  spseBaseUrl,
  userPPK,
}, testInfo) {
  if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  expect(manifest.packageType).toBe('Non-Tender');
  expect(['Penunjukan Langsung', 'Pengadaan Langsung']).toContain(manifest.metodePemilihan);
  expect(manifest.procurementPackageId).toBeTruthy();
  expect(manifest.flow10SppbjId).toBeTruthy();

  const loginPage = new LoginPage(page);
  const activePage = await loginPage.login(
    process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
    process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
    spseBaseUrl,
    { organization: flow14Data.ppkOrganization, }
  );
  const scheduleActivation = await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: flow14Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow14Data.stageName,
  });
  const paymentPage = new PaymentPage(activePage);
  const bapUrl = await paymentPage.open(manifest);
  const before = await paymentPage.inspect();
  await testInfo.attach('e-kontrak-payment-before', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  const persistedKeys = [
    'signingOfficerTitle',
    'bapNumber',
    'bapDate',
    'bastNumber',
    'bastDate',
  ];
  const alreadyPersisted = persistedKeys.every((key) => (
    before.fields[key] === String(flow14Data[key]).trim()
  ));
  let evidence;
  if (alreadyPersisted) {
    evidence = {
      url: bapUrl,
      saved: true,
      alreadyPersisted: true,
      persisted: await paymentPage.validatePersisted(flow14Data),
    };
  } else if (persistedKeys.every((key) => !before.fields[key])) {
    await paymentPage.fillForm(flow14Data);
    evidence = await paymentPage.save();
  } else {
    throw new Error('Form Pembayaran server sudah berisi data berbeda; otomatisasi menolak menimpa.');
  }
  await testInfo.attach('e-kontrak-payment-after-save', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const listAfter = await paymentPage.inspectEkontrakList();
  await testInfo.attach('e-kontrak-list-after-payment', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const completeEvidence = {
    scenario: 'PPK berhasil isi Pembayaran pada e-Kontrak pasca-SPP',
    packageId: manifest.procurementPackageId,
    sppbjId: manifest.flow10SppbjId,
    contractId: paymentPage.contractId,
    environment: new URL(spseBaseUrl).origin,
    trainingSession: scheduleActivation.sessionNumber,
    schedule: scheduleActivation,
    bapUrl,
    before,
    data: flow14Data,
    payment: evidence,
    listAfter,
    completedAt: new Date().toISOString(),
  };
  await testInfo.attach('e-kontrak-payment-evidence', {
    body: JSON.stringify(completeEvidence, null, 2),
    contentType: 'application/json',
  });
  updatePackageManifest(manifestPath, {
    ...buildPackageStageScheduleEvidence('flow14', scheduleActivation),
    flow14PaymentEvidence: completeEvidence,
    flow14PaymentCompletedAt: completeEvidence.completedAt,
  });
  expect(evidence.saved).toBeTruthy();
  expect(evidence.persisted.persisted).toBeTruthy();
  expect(listAfter.controls.Pembayaran?.disabled).toBeFalsy();
}

if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') {
  test('Flow 14 e-Kontrak: PPK isi Pembayaran', { tag: ['@QA-T1', '@feature:e-kontrak', '@e2e'], }, runPayment);
}
