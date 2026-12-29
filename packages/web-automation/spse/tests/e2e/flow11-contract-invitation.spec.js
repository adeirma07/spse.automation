import fs from 'fs';
import path from 'path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { SppbjPage } from '../../pom/paket/sppbj.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow11Data } from '../../fixtures/data/flow11.data.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';
import { runOptionalPostalEmailValidation } from '../../utils/postal-email-validator.js';

export async function runContractInvitation({
  page,
  spseBaseUrl,
  userPPK,
}) {
  if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  expect([
    'FLOW11_CONTRACT_DRAFT_SAVED',
    'FLOW11_CONTRACT_INVITATION_SENT',
    'FLOW11_CONTRACT_SIGNED',
  ]).toContain(manifest.status);
  expect(manifest.procurementPackageId).toBeTruthy();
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
  const sppbjPage = new SppbjPage(activePage);
  const evidence = await sppbjPage.sendContractInvitation(manifest, {
    ...flow11Data,
    invitationStart: flow11Data.invitationStart
      || scheduleActivation.start,
    invitationEnd: flow11Data.invitationEnd || scheduleActivation.end,
    invitationLink: flow11Data.invitationLink || new URL(
      `/spse/nontender/${manifest.procurementPackageId}`,
      activePage.url()
    ).href,
  });
  updatePackageManifest(manifestPath, {
    status: manifest.status === 'FLOW11_CONTRACT_DRAFT_SAVED'
      ? 'FLOW11_CONTRACT_INVITATION_SENT'
      : manifest.status,
    ...buildPackageStageScheduleEvidence('flow11', scheduleActivation),
    flow11ContractTime: scheduleActivation.appliedSessionTime,
    flow11InvitationEvidence: evidence,
    flow11InvitationSentAt: new Date().toISOString(),
  });
  expect(evidence.sent).toBeTruthy();
  await runOptionalPostalEmailValidation({
    manifestPath,
    stages: ['flow11'],
    fallbackPpkUsername: userPPK?.username || null,
  });
}

if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') {
  test('Flow 11 mengirim undangan kontrak kepada Penyedia', { tag: ['@QA-T1', '@feature:flow11', '@e2e'], }, runContractInvitation);
}
