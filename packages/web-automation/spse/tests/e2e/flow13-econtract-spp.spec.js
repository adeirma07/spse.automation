import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { SppPage } from '../../pom/paket/spp.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow13Data } from '../../fixtures/data/flow13.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

export async function runSpp({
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
    { organization: flow13Data.ppkOrganization, }
  );
  const scheduleActivation = await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: flow13Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow13Data.stageName,
  });
  const sppPage = new SppPage(activePage);
  const formUrl = await sppPage.open(manifest);
  const before = await sppPage.inspect();
  await testInfo.attach('e-kontrak-spp-before', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });

  const expectedKeys = [
    'sppNumber',
    'sppDate',
    'receivedDate',
    'completionTime',
    'completionDate',
    'shippingAddress',
    'city',
  ].filter(key => !(before.documentType === 'SPMK' && key === 'shippingAddress'
    && !before.renderedFields.includes(key)));
  const alreadyPersisted = expectedKeys.every((key) => (
    before.fields[key] === String(flow13Data[key]).trim()
  ));
  let evidence;
  if (alreadyPersisted) {
    evidence = {
      url: formUrl,
      saved: true,
      alreadyPersisted: true,
      persisted: await sppPage.validatePersisted(flow13Data),
    };
  } else if (expectedKeys.every((key) => !before.fields[key])) {
    await sppPage.fillForm(flow13Data);
    evidence = await sppPage.save();
  } else {
    throw new Error('Form SPP server sudah berisi data berbeda; otomatisasi menolak menimpa.');
  }
  await testInfo.attach('e-kontrak-spp-after-save', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const listAfter = await sppPage.inspectList(flow13Data);
  await testInfo.attach('e-kontrak-spp-list-after-save', {
    body: await activePage.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  const completeEvidence = {
    scenario: 'PPK berhasil isi SPP pada e-Kontrak pasca-SSKK',
    packageId: manifest.procurementPackageId,
    sppbjId: manifest.flow10SppbjId,
    contractId: sppPage.contractId,
    environment: new URL(spseBaseUrl).origin,
    trainingSession: scheduleActivation.sessionNumber,
    schedule: scheduleActivation,
    formUrl,
    before,
    data: flow13Data,
    spp: evidence,
    listAfter,
    completedAt: new Date().toISOString(),
  };
  await testInfo.attach('e-kontrak-spp-evidence', {
    body: JSON.stringify(completeEvidence, null, 2),
    contentType: 'application/json',
  });
  updatePackageManifest(manifestPath, {
    ...buildPackageStageScheduleEvidence('flow13', scheduleActivation),
    flow13SppEvidence: completeEvidence,
    flow13SppCompletedAt: completeEvidence.completedAt,
  });
  expect(evidence.saved).toBeTruthy();
  expect(evidence.persisted.persisted).toBeTruthy();
  expect(listAfter.hasSavedNumber).toBeTruthy();
}

if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') {
  test('Flow 13 e-Kontrak: PPK isi SPP', { tag: ['@QA-T1', '@feature:e-kontrak', '@e2e'], }, runSpp);
}
