import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { PaymentPage } from '../../pom/paket/payment.page.js';
import { StatusContractPage } from '../../pom/paket/status-contract.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test('Preproduction: progres 100% dan inspeksi kelanjutan penyelesaian kontrak', { tag: ['@QA-T1', '@e2e'] }, async ({
  page, spseBaseUrl, userPPK, packageManifest
}, testInfo) => {
  test.skip(process.env.SPSE_PREPROD_COMPLETION !== 'true', 'Opt-in pengujian penyelesaian preproduction.');
  test.setTimeout(600000);
  expect(new URL(spseBaseUrl).hostname).toBe('pengadaan-preproduction.eproc.dev');
  const { manifest, manifestPath } = packageManifest;
  expect(manifest.flow14PaymentCompletedAt).toBeTruthy();
  expect(manifest.flow12SskkEvidence.payment.persisted.paymentMethod).toBe('Sekaligus');
  const activePage = await new LoginPage(page).login(
    process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
    process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
    spseBaseUrl,
    { organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION }
  );
  const rawSession = process.env.SPSE_TRAINING_SESSION_ID?.trim()
    || process.env.SPSE_FLOW15_SESSION?.trim()
    || 'QA_Reza';
  await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: /^\d+$/.test(rawSession) ? Number(rawSession) : rawSession,
    packageId: manifest.procurementPackageId,
    stageName: 'Penandatanganan Kontrak',
  });
  const documentPath = fs.existsSync(path.resolve('packages/common-module/fixtures/documents/datatest.pdf'))
    ? path.resolve('packages/common-module/fixtures/documents/datatest.pdf')
    : path.resolve('../../packages/common-module/fixtures/documents/datatest.pdf');
  const payment = new PaymentPage(activePage);
  await payment.open(manifest);
  const progress = await payment.completePhysicalProgress();
  updatePackageManifest(manifestPath, {
    preproductionPhysicalProgress: manifest.preproductionPhysicalProgress || progress,
    preproductionPhysicalProgressLastVerified: progress,
  });
  const status = new StatusContractPage(activePage);
  const opened = await status.open(manifest);
  if (!opened?.alreadyFinal) {
    const complete = activePage.locator('input[name="status"][value="0"]');
    await complete.check();
    await complete.dispatchEvent('change');
    await complete.evaluate(element => {
      if (window.jQuery) window.jQuery(element).trigger('change');
    });
  }
  const inspection = await status.inspect();
  await captureGuideStep(activePage, {
    instruction: 'Periksa pilihan status kontrak setelah progres 100%',
    action: 'Validasi',
    expected: 'Kontrol status kontrak dan tindakan lanjut terlihat.',
  });
  const root = path.dirname(manifestPath);
  fs.writeFileSync(path.join(root, 'completion-status-surface.json'), JSON.stringify({
    opened,
    inspection,
    controls: await activePage.locator('input:not([type="hidden"]),button:visible').evaluateAll(elements => elements.map(element => ({
      tag: element.tagName,
      id: element.id,
      name: element.name,
      type: element.type,
      text: element.textContent?.trim(),
      value: element.type === 'password' ? '[REDACTED]' : element.value,
    }))),
  }, null, 2));
  await testInfo.attach('status-contract-surface', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png'
  });
  let pending;
  if (!opened?.alreadyFinal) {
    status.paymentProofDocument = documentPath;
    status.paymentProofDate = process.env.SPSE_EKONTRAK_PAYMENT_DATE || '2026-10-16';
    pending = await status.save({
      value: '0',
      label: 'Selesai',
      expectedStatuses: ['Menunggu']
    });
  } else {
    pending = {
      persistedStatus: await status.inspectEkontrakStatus(),
      alreadyPersisted: true
    };
  }
  expect(pending.persistedStatus.text).toBe('Menunggu');
  const pendingEvidence = {
    ...pending,
    verifiedAt: new Date().toISOString()
  };
  updatePackageManifest(manifestPath, { preproductionCompletionPending: pendingEvidence });
  await captureGuideStep(activePage, {
    instruction: 'Status kontrak Menunggu terverifikasi setelah pengajuan dan refresh',
    action: 'Validasi',
    expected: 'Paket baru menunggu persetujuan penyedia.',
  });
});
