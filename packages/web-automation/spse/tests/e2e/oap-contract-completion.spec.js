import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { PaymentPage } from '../../pom/paket/payment.page.js';
import { StatusContractPage } from '../../pom/paket/status-contract.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test('OAP: progres 100% dan pengajuan penyelesaian kontrak oleh PPK', { tag: ['@QA-T1', '@e2e'] }, async ({
  page, spseBaseUrl, userPPK, packageManifest,
}) => {
  test.skip(process.env.SPSE_OAP_COMPLETION !== 'true', 'Opt-in penyelesaian paket OAP uji.');
  test.setTimeout(600000);
  const { manifest, manifestPath } = packageManifest;
  expect(manifest.flow14PaymentCompletedAt).toBeTruthy();
  const active = await new LoginPage(page).login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT,
  });
  await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(active),
    sessionNumber: process.env.SPSE_TRAINING_SESSION_ID,
    packageId: manifest.procurementPackageId,
    stageName: 'Penandatanganan Kontrak',
  });
  const payment = new PaymentPage(active);
  await payment.open(manifest);
  const progress = await payment.completePhysicalProgress();
  updatePackageManifest(manifestPath, { oapPhysicalProgress: progress });
  const status = new StatusContractPage(active);
  const opened = await status.open(manifest);
  let result;
  if (opened?.alreadyFinal) {
    result = {
      alreadyPersisted: true,
      persistedStatus: await status.inspectEkontrakStatus()
    };
  } else {
    status.paymentProofDocument = path.resolve('../../packages/common-module/fixtures/documents/datatest.pdf');
    status.paymentProofDate = process.env.SPSE_EKONTRAK_PAYMENT_DATE;
    result = await status.save({
      value: '0',
      label: 'Selesai',
      expectedStatuses: ['Menunggu', 'Selesai']
    });
  }
  expect(['Menunggu', 'Selesai']).toContain(result.persistedStatus.text);
  updatePackageManifest(manifestPath, {
    oapCompletionSubmission: {
      ...result,
      verifiedAt: new Date().toISOString()
    },
  });
  await captureGuideStep(active, {
    instruction: `Status kontrak ${result.persistedStatus.text} terverifikasi setelah pengajuan PPK`,
    action: 'Validasi',
    expected: 'Menunggu adalah checkpoint persetujuan penyedia; status akhir harus Selesai.',
  });
});
