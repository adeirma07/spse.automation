import { verifyUploadDownload } from '../../utils/verify-upload-download.js';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { SskkPage } from '../../pom/paket/sskk.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow12Data } from '../../fixtures/data/flow12.data.js';
import { activatePackageStageSession, buildPackageStageScheduleEvidence } from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

export async function runSskk({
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
    { organization: flow12Data.ppkOrganization, }
  );
  const scheduleActivation = await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: flow12Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow12Data.stageName,
  });
  const sskkPage = new SskkPage(activePage);
  const sskkUrl = await sskkPage.open(manifest);
  const before = await sskkPage.inspect();
  await testInfo.attach('e-kontrak-sskk-before', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  let uploadEvidence;
  const expectedSskkName = path.basename(flow12Data.sskkDocument);
  // The Rancangan Kontrak link can have the same file name. Only the
  // dedicated SSKK upload table proves an existing SSKK document.
  const existingSskk = before.sskkDocuments.find(({ name }) => name === expectedSskkName);
  if (existingSskk) {
    uploadEvidence = {
      uploaded: true,
      alreadyPersisted: true,
      fileName: existingSskk.name,
      documentHref: existingSskk.href,
      persisted: before,
    };
  } else {
    uploadEvidence = await sskkPage.uploadDocument(flow12Data.sskkDocument);
  }
  if (process.env.SPSE_VALIDATE_UPLOAD_DOWNLOADS === 'true') {
    const file = uploadEvidence.persisted?.sskkDocuments?.find(item => item.name === expectedSskkName);
    const href = uploadEvidence.documentHref || file?.href;
    if (!href) throw new Error('Tautan unduhan dokumen SSKK tersimpan tidak ditemukan.');
    uploadEvidence.download = await verifyUploadDownload({
      request: activePage.request,
      url: new URL(href, activePage.url()).href,
      filePath: flow12Data.sskkDocument,
      label: 'SSKK',
    });
  }
  await testInfo.attach('e-kontrak-sskk-after-upload', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  const paymentEvidence = process.env.SPSE_EKONTRAK_SKIP_PAYMENT === 'true'
    ? {
      saved: false,
      skipped: true,
      reason: 'Mutation cara pembayaran ditunda; test ini hanya menjalankan Upload SSKK.',
      method: before.paymentMethod,
      persisted: before,
    }
    : before.paymentMethod === flow12Data.paymentMethod
      ? {
        saved: true,
        alreadyPersisted: true,
        method: before.paymentMethod,
        persisted: before,
      }
      : await sskkPage.savePayment({
        method: flow12Data.paymentMethod,
        installments: flow12Data.installments,
        months: flow12Data.months,
      });
  const listEvidence = await sskkPage.inspectList();
  await testInfo.attach('e-kontrak-list-after-sskk', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  const evidence = {
    scenario: 'PPK berhasil Upload SSKK pada e-Kontrak pasca-SPPBJ',
    packageId: manifest.procurementPackageId,
    sppbjId: manifest.flow10SppbjId,
    environment: new URL(spseBaseUrl).origin,
    trainingSession: scheduleActivation.sessionNumber,
    schedule: scheduleActivation,
    sskkUrl,
    before,
    upload: uploadEvidence,
    payment: paymentEvidence,
    listAfter: listEvidence,
    completedAt: new Date().toISOString(),
  };
  await testInfo.attach('e-kontrak-sskk-evidence', {
    body: JSON.stringify(evidence, null, 2),
    contentType: 'application/json',
  });
  updatePackageManifest(manifestPath, {
    ...buildPackageStageScheduleEvidence('flow12', scheduleActivation),
    flow12SskkEvidence: evidence,
    flow12SskkCompletedAt: evidence.completedAt,
  });
  expect(uploadEvidence.uploaded).toBeTruthy();
  expect(paymentEvidence.saved || paymentEvidence.skipped).toBeTruthy();
  expect(listEvidence.url).toContain('/spse/sppbj-pl/listsppbjpl');
}

if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') {
  test('e-Kontrak pasca-SPPBJ: PPK upload SSKK dan simpan cara pembayaran', { tag: ['@QA-T1', '@feature:e-kontrak', '@e2e'], }, runSskk);
}
