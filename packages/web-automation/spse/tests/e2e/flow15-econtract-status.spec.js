import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { StatusContractPage } from '../../pom/paket/status-contract.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow15Data } from '../../fixtures/data/flow15.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

test('Flow 15 e-Kontrak: PPK pilih Status Kontrak', { tag: ['@QA-T1', '@feature:e-kontrak', '@e2e'], }, async ({
  page,
  spseBaseUrl,
  userPPK,
}, testInfo) => {
  test.setTimeout(600000);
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
    { organization: flow15Data.ppkOrganization, }
  );
  const scheduleActivation = await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: flow15Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow15Data.stageName,
  });
  const statusPage = new StatusContractPage(activePage);
  const opened = await statusPage.open(manifest);
  if (process.env.SPSE_FLOW15_INSPECT_ONLY === '1') {
    await activePage.goto(statusPage.eKontrakUrl, { waitUntil: 'domcontentloaded' });
    const persistedStatus = await statusPage.inspectEkontrakStatus();
    const evidence = {
      scenario: 'Inspeksi read-only Status Kontrak e-Kontrak',
      packageId: manifest.procurementPackageId,
      sppbjId: manifest.flow10SppbjId,
      environment: new URL(spseBaseUrl).origin,
      trainingSession: scheduleActivation.sessionNumber,
      schedule: scheduleActivation,
      persistedStatus,
      inspectedAt: new Date().toISOString(),
    };
    evidence.verification = persistedStatus.text
      .toLowerCase()
      .includes(flow15Data.statusLabel.toLowerCase())
      ? 'PASS_PERSISTED_SELESAI'
      : 'BLOCKED_PENDING_EXTERNAL_PAYMENT_CALLBACK';
    await testInfo.attach('e-kontrak-status-read-only-evidence', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
    if (!/Selesai|Menunggu|Pilih/i.test(persistedStatus.text)) {
      throw new Error(`Status e-Kontrak tidak dikenali: ${persistedStatus.text || '-'}`);
    }
    return;
  }
  if (opened?.alreadyFinal) {
    const evidence = {
      alreadyFinal: true,
      saved: true,
      statusLabel: opened.statusText,
      persistedStatus: opened,
    };
    await testInfo.attach('e-kontrak-status-final', {
      body: await activePage.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
    updatePackageManifest(manifestPath, {
      ...buildPackageStageScheduleEvidence('flow15', scheduleActivation),
      flow15StatusEvidence: evidence,
      flow15StatusCompletedAt: new Date().toISOString(),
    });
    if (!opened.statusText.toLowerCase().includes(flow15Data.statusLabel.toLowerCase())) {
      throw new Error(`Status final tidak sesuai: ${opened.statusText}`);
    }
    return;
  }
  const before = await statusPage.inspect();
  await testInfo.attach('e-kontrak-status-before', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const selected = before.options.find((option) => option.value === flow15Data.statusValue);
  expect(selected).toBeTruthy();
  let evidence;
  if (selected.checked) {
    evidence = {
      saved: true,
      alreadyPersisted: true,
      label: flow15Data.statusLabel,
      value: flow15Data.statusValue,
      persistedStatus: before,
    };
  } else {
    statusPage.paymentProofDocument = flow15Data.paymentProofDocument;
    statusPage.paymentProofDate = flow15Data.paymentDate;
    evidence = await statusPage.save({
      value: flow15Data.statusValue,
      label: flow15Data.statusLabel,
    });
  }
  await testInfo.attach('e-kontrak-status-after-save', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const completeEvidence = {
    scenario: 'PPK berhasil pilih Status Kontrak pada e-Kontrak',
    packageId: manifest.procurementPackageId,
    sppbjId: manifest.flow10SppbjId,
    environment: new URL(spseBaseUrl).origin,
    trainingSession: scheduleActivation.sessionNumber,
    schedule: scheduleActivation,
    before,
    data: flow15Data,
    status: evidence,
    completedAt: new Date().toISOString(),
  };
  await testInfo.attach('e-kontrak-status-evidence', {
    body: JSON.stringify(completeEvidence, null, 2),
    contentType: 'application/json',
  });
  updatePackageManifest(manifestPath, {
    ...buildPackageStageScheduleEvidence('flow15', scheduleActivation),
    flow15StatusEvidence: completeEvidence,
    flow15StatusCompletedAt: completeEvidence.completedAt,
  });
  expect(evidence.saved).toBeTruthy();
  expect(evidence.persistedStatus.text.toLowerCase()).toContain(flow15Data.statusLabel.toLowerCase());
});
