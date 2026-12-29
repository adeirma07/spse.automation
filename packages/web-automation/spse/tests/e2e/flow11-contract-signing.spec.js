import { test, expect } from '../../fixtures/workflow.fixture.js';
import { createActorEvidenceContext, closeActorEvidenceContext } from '../../utils/actor-video-evidence.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ContractPage } from '../../pom/paket/contract.page.js';
import { ContractSigningPage } from '../../pom/paket/contract-signing.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow11Data } from '../../fixtures/data/flow11.data.js';
import { assertSigningSurfacesAvailable } from '../../utils/contract-signing.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';
import {
  PACKAGE_STATUS,
  readPackageManifest,
  transitionPackageManifest,
} from '../../utils/package-manifest.js';

const INVITATION_SENT = PACKAGE_STATUS.FLOW11_CONTRACT_INVITATION_SENT;
const CONTRACT_SIGNED = PACKAGE_STATUS.FLOW11_CONTRACT_SIGNED;

async function attachJson(name, value) {
  await test.info().attach(name, {
    body: Buffer.from(JSON.stringify(value, null, 2)),
    contentType: 'application/json',
  });
}

async function readProviderFinalEvidence({
  signingPage,
  packagePage,
  manifest,
}) {
  const detailStatusCandidates = await signingPage.readStatusCandidates();
  await packagePage.verifyPackageOnHome(manifest);
  const packageRow = await packagePage.findPackageRowAcrossPages(manifest);
  const packageRowText = (await packageRow.innerText())
    .replace(/\s+/g, ' ')
    .trim();
  const packageCells = (await packageRow.locator('td').allTextContents())
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return signingPage.validateFinalStatus({
    statusCandidates: [
      ...detailStatusCandidates,
      ...packageCells,
    ],
    packageRowText,
  });
}

export async function runContractSigning({
  page,
  browser,
  spseBaseUrl,
  packageManifest,
  providerActor,
  userPPK,
}) {
  if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') test.setTimeout(600000);
  const { manifestPath, manifest } = packageManifest;
  expect([INVITATION_SENT, CONTRACT_SIGNED]).toContain(manifest.status);
  expect(manifest.flow10SppbjId).toBeTruthy();

  const providerContext = await createActorEvidenceContext(browser, test.info(), 'contract-signing-provider', {
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta',
  });
  const providerPage = await providerContext.newPage();
  providerPage.on('dialog', async (dialog) => dialog.accept());

  try {
    const providerLogin = new ProviderLoginPage(providerPage);
    const activeProviderPage = await providerLogin.login(
      providerActor,
      spseBaseUrl
    );
    const providerSchedule = await activatePackageStageSession({
      sessionPage: new TrainingSessionPage(activeProviderPage),
      sessionNumber: flow11Data.sessionNumber,
      packageId: manifest.procurementPackageId,
      stageName: flow11Data.stageName,
      timeOverride: flow11Data.contractTime,
    });
    await attachJson('jadwal-penandatanganan-penyedia', providerSchedule);
    const providerPackagePage = new ProviderPackagePage(activeProviderPage);
    await providerPackagePage
      .openAcceptedNonTenderPackageFromHome(manifest);
    const providerSigningPage = new ContractSigningPage(activeProviderPage);
    await providerSigningPage.openSigningStage(manifest.procurementPackageId);
    const providerDiscoveryBeforePpk = await providerSigningPage
      .discoverSigningSurface('Penyedia sebelum tanda tangan PPK');

    if (manifest.status === CONTRACT_SIGNED) {
      const finalEvidence = await readProviderFinalEvidence({
        signingPage: providerSigningPage,
        packagePage: providerPackagePage,
        manifest,
      });
      await attachJson('validasi-status-kontrak-final', finalEvidence);
      return;
    }

    const ppkLogin = new LoginPage(page);
    const ppkPage = await ppkLogin.login(
      process.env.SPSE_FLOW10_PPK_USERNAME
        || userPPK.username,
      process.env.SPSE_FLOW10_PPK_PASSWORD
        || userPPK.password,
      spseBaseUrl,
      { organization: flow11Data.ppkOrganization, }
    );
    const ppkSchedule = await activatePackageStageSession({
      sessionPage: new TrainingSessionPage(ppkPage),
      sessionNumber: flow11Data.sessionNumber,
      packageId: manifest.procurementPackageId,
      stageName: flow11Data.stageName,
      timeOverride: flow11Data.contractTime,
    });
    await attachJson('jadwal-penandatanganan-ppk', ppkSchedule);
    await new ContractPage(ppkPage).open(manifest);
    const ppkSigningPage = new ContractSigningPage(ppkPage);
    await ppkSigningPage.openSigningStage(manifest.procurementPackageId);
    const ppkDiscovery = await ppkSigningPage
      .discoverSigningSurface('PPK');
    await attachJson('discovery-kontrol-penandatanganan', {
      ppk: ppkDiscovery,
      providerBeforePpk: providerDiscoveryBeforePpk,
    });

    try {
      assertSigningSurfacesAvailable([ppkDiscovery]);
    } catch (error) {
      error.message += ' Discovery Penyedia awal: '
        + JSON.stringify(providerDiscoveryBeforePpk);
      throw error;
    }
    const ppkSigningEvidence = await ppkSigningPage.sign('PPK');
    await attachJson('evidence-tanda-tangan-ppk', ppkSigningEvidence);

    await activeProviderPage.reload({ waitUntil: 'domcontentloaded' });
    const providerDiscovery = await providerSigningPage
      .discoverSigningSurface('Penyedia');
    await attachJson(
      'discovery-kontrol-penyedia-setelah-ppk',
      providerDiscovery
    );
    assertSigningSurfacesAvailable([providerDiscovery]);
    const providerSigningEvidence = await providerSigningPage
      .sign('Penyedia');
    await attachJson(
      'evidence-tanda-tangan-penyedia',
      providerSigningEvidence
    );

    const finalEvidence = await readProviderFinalEvidence({
      signingPage: providerSigningPage,
      packagePage: providerPackagePage,
      manifest,
    });
    await attachJson('validasi-status-kontrak-final', finalEvidence);

    const latestManifest = readPackageManifest(manifestPath);
    transitionPackageManifest(manifestPath, {
      from: INVITATION_SENT,
      to: CONTRACT_SIGNED,
      expectedRevision: latestManifest.revision,
      actor: `${flow11Data.ppkOrganization} / ${providerActor.displayName}`,
      reason: 'Tanda tangan PPK dan Penyedia serta status SIGNED/SELESAI tervalidasi.',
      updates: {
        flow11PpkSigningEvidence: ppkSigningEvidence,
        flow11ProviderSigningEvidence: providerSigningEvidence,
        flow11FinalStatusEvidence: finalEvidence,
        flow11ContractSignedAt: new Date().toISOString(),
      },
    });
  } finally {
    await closeActorEvidenceContext(providerContext, test.info());
  }
}

if (process.env.SPSE_ECONTRACT_COMBINED !== 'true') {
  test('Flow 11 PPK dan Penyedia menandatangani kontrak sampai SIGNED/SELESAI', { tag: ['@QA-T1', '@feature:flow11', '@e2e'], }, runContractSigning);
}
