import fs from 'fs';
import path from 'path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { ContractPage } from '../../pom/paket/contract.page.js';
import { flow11Data } from '../../fixtures/data/flow11.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

export async function runContractDraft({
  page,
  spseBaseUrl,
  userPPK,
}) {
  if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  expect([
    'FLOW10_SPPBJ_COMPLETED',
    'FLOW11_CONTRACT_DRAFT_SAVED',
    'FLOW11_CONTRACT_INVITATION_SENT',
    'FLOW11_CONTRACT_SIGNED',
  ]).toContain(manifest.status);
  expect(manifest.flow10SppbjId).toBeTruthy();
  const negotiatedTotal = manifest.flow8TotalAfterTax?.replace(/^Rp\.?\s*/i, '');
  const contractData = process.env.SPSE_FLOW11_UMK_VALUE || !negotiatedTotal
    ? flow11Data
    : {
      ...flow11Data,
      umkValue: negotiatedTotal
    };
  const loginPage = new LoginPage(page);
  const activePage = await loginPage.login(
    process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
    process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
    spseBaseUrl,
    { organization: flow11Data.ppkOrganization, }
  );
  const scheduleActivation = await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: flow11Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow11Data.stageName,
    timeOverride: flow11Data.contractTime,
  });
  const contractPage = new ContractPage(activePage);
  await contractPage.open(manifest);
  const currentContract = await contractPage.inspectCurrent(contractData);
  let evidence;
  if (currentContract.persisted) {
    evidence = {
      url: currentContract.detailUrl,
      persisted: currentContract,
      saved: true,
      alreadyPersisted: true,
    };
  } else if (currentContract.empty) {
    await contractPage.fillForm(contractData);
    evidence = await contractPage.save();
  } else {
    throw new Error(
      'Draf kontrak server sudah berisi data berbeda; otomatisasi menolak menimpa.'
    );
  }
  updatePackageManifest(manifestPath, {
    status: manifest.status === 'FLOW10_SPPBJ_COMPLETED'
      ? 'FLOW11_CONTRACT_DRAFT_SAVED'
      : manifest.status,
    ...buildPackageStageScheduleEvidence('flow11', scheduleActivation),
    // Alias lama dipertahankan agar consumer manifest yang ada tetap bekerja.
    flow11ContractTime: scheduleActivation.appliedSessionTime,
    flow11ContractNumber: flow11Data.contractNumber,
    flow11Evidence: evidence,
    flow11CompletedAt: new Date().toISOString(),
  });
  expect(evidence.saved).toBeTruthy();
}

if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') {
  test('Flow 11 draf Surat Perjanjian oleh PPK', { tag: ['@QA-T1', '@feature:flow11', '@e2e'], }, runContractDraft);
}
