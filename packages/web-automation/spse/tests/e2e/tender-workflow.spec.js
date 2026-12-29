import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { TenderPage } from '../../pom/paket/tender.page.js';
import { FormTenderPage } from '../../pom/paket/form-tender.page.js';
import { NewUiTenderPage } from '../../pom/new-ui/tender.page.js';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor, loginTenderAtHost } from '../../tender/session.js';
import { selectPackageHost } from '../../tender/package-route.js';
import { TenderAssignmentPage } from '../../tender/assignment.page.js';
import { NewUiTenderAssignmentPage } from '../../tender/assignment-new-ui.page.js';
import { TenderPreparationPage } from '../../tender/preparation.page.js';
import { TenderApprovalPage } from '../../tender/approval.page.js';
import { TenderProviderRegistrationPage } from '../../tender/provider-registration.page.js';
import { TenderClarificationPage } from '../../tender/clarification.page.js';
import { TenderOfferPage } from '../../tender/offer.page.js';
import { TenderOpeningPage } from '../../tender/opening.page.js';
import { TenderEvaluationPage } from '../../tender/evaluation.page.js';
import { TenderQualificationPage } from '../../tender/qualification.page.js';
import { TenderShortlistPage } from '../../tender/shortlist.page.js';
import { TenderWinnerPage } from '../../tender/winner.page.js';
import { TenderObjectionPage } from '../../tender/objection.page.js';
import { TenderNegotiationPage } from '../../tender/negotiation.page.js';
import { TenderSppbjPage } from '../../tender/sppbj.page.js';
import { TenderContractPage } from '../../tender/contract.page.js';
import { assertTenderStageCompletion } from '../../tender/completion.js';
import { tenderFailureEvidence } from '../../tender/failure-evidence.js';
import { ProviderOfferPage } from '../../pom/paket/provider-offer.page.js';
import { TenderRecipePage } from '../../tender/recipe.page.js';
import {
  stagesForScenario, stageById, assertCheckpoint, saveState, validateRecipe
} from '../../tender/workflow.js';
import { tenderScenarioContext, assertTenderScenarioContext } from '../../tender/scenario-context.js';
import {
  NATIVE_TENDER_STAGES, tenderPreflight, tenderStageRequirements
} from '../../tender/preflight.js';

async function createTenderPackage({
  initialPage, scenario, state, manifestFile, stage,
}) {
  let page = initialPage;
  const targetName = scenario.kuppbjName;
  const data = scenario.packageData;
  const route = await selectPackageHost(page, scenario, (tab, url) => loginTenderAtHost(tab, stage.actor, url));
  page = route.page;
  state.baseUrl = route.baseUrl;
  state.loginBaseUrl = scenario.baseUrl;
  state.fallbackFromStatus = route.fallbackFromStatus;
  if (scenario.uiMode === 'new') {
    const tender = new NewUiTenderPage(page);
    if (state.packageId) {
      await page.goto(new URL(`/spse/paket/${state.packageId}/edit?step=2`, route.baseUrl).href, { waitUntil: 'domcontentloaded' });
    } else {
      await tender.selectSatkerAndMetode({
        ...data.selection,
        metodeLabel: data.selection.rupMetodeLabel || data.selection.metodeLabel,
      });
      const plannedHps = data.package.kbkiItems.reduce((sum, item) => sum + Number(item.harga), 0);
      const selectedRup = await tender.selectRencanaAndCreatePaket({
        rupId: data.selection.rupId,
        rupName: data.selection.rupName,
        plannedHps,
        beforeCreate: async ({
          rupId, rupName, rowText, pagu
        }) => {
          state.rupId = String(rupId);
          state.rupName = rupName || rowText;
          state.rupPagu = pagu;
          state.rupWorkUnit = data.selection.satkerQuery;
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        },
      });
      state.rupId = String(selectedRup.rupId);
      state.rupName = data.selection.rupName || selectedRup.rupName;
      state.rupPagu = selectedRup.pagu;
      state.rupWorkUnit = data.selection.satkerQuery;
      state.packageName = scenario.packageName || data.package.createName({
        metodeLabel: data.selection.metodeLabel || 'Tender',
        nama: state.rupName,
      });
      const packageId = await tender.fillNamaPaket(state.packageName, scenario.packageLocation);
      state.packageId = packageId;
      state.packageUrl = new URL(`/spse/paket/${packageId}/edit`, route.baseUrl).href;
      saveState(manifestFile, state);
    }
    const hpsEvidence = await tender.fillRincianHpsAndKbki(data.package.kbkiItems);
    const documentEvidence = await tender.uploadPreparationDocuments(data.documents.tenderPreparation);
    await tender.advanceToNotification();
    const notificationEvidence = await tender.selectUkpbjAndNotify(data.documents.notaDinasPpk, {
      organization: 'Kota Cirebon',
      displayName: targetName,
    });
    return {
      page,
      evidence: {
        packageId: state.packageId,
        rupId: state.rupId,
        rupName: state.rupName,
        rupWorkUnit: state.rupWorkUnit,
        rupPagu: state.rupPagu,
        hps: hpsEvidence,
        preparationDocuments: documentEvidence,
        notification: notificationEvidence,
        packageUrl: new URL(page.url()).origin + new URL(page.url()).pathname + new URL(page.url()).search,
      },
    };
  }
  const tender = new TenderPage(page);
  const form = new FormTenderPage(page);
  await tender.selectSatkerAndMetode(data.selection);
  const plannedHps = data.package.kbkiItems.reduce((sum, item) => sum + Number(item.harga), 0);
  const selectedRup = await tender.chooseEligibleRup({
    rupId: data.selection.rupId,
    rupName: data.selection.rupName,
    plannedHps,
  });
  state.rupId = selectedRup.rupId;
  state.rupName = data.selection.rupName || selectedRup.text;
  state.rupPagu = selectedRup.pagu;
  state.rupWorkUnit = data.selection.satkerQuery;
  const rup = await tender.selectRencanaAndCreatePaket({
    beforeCreate: async () => {
      page.once('dialog', async dialog => {
        if (dialog.type() === 'confirm' && dialog.message() === 'Apakah benar ini Paket Anda?') await dialog.accept();
        else await dialog.dismiss();
      });
      state.inFlight = stage.id;
      saveState(manifestFile, state);
    },
    rupIndex: data.selection.rupIndex,
    rupName: data.selection.rupName,
    rupId: selectedRup.rupId,
    metodeLabel: scenario.packageData.selection.metodeLabel || 'Tender',
    plannedHps,
  });
  state.packageName = scenario.packageName || data.package.createName(rup);
  await expect.poll(() => form.getActivePage().url(), { timeout: 30000 }).toMatch(/\/paket\/[^/?]+/);
  state.packageId = form.getActivePage().url().match(/\/paket\/([^/?]+)/)?.[1];
  if (!state.packageId) throw new Error('ID draft Tender tidak ditemukan.');
  saveState(manifestFile, state);
  await form.fillNamaPaket(state.packageName);
  await form.fillRincianHPSAndKBKI(data.package.kbkiItems);
  await form.uploadDokumenLampiran(data.documents.preparation);
  // Explicit name prevents the legacy helper from silently choosing the first KUPPBJ.
  const choose = form.getActivePage().getByRole('link', { name: /Pilih Kepala UKPBJ/i });
  await choose.click();
  const row = form.getActivePage().getByRole('row').filter({ hasText: targetName });
  await expect(row).toHaveCount(1);
  await row.getByRole('link', {
    name: 'Pilih',
    exact: true
  }).click();
  await expect(form.getActivePage().locator('#main')).toContainText(targetName);
  await form.selectKepalaUkpbjAndSubmit(data.documents.notaDinasPpk);
  return {
    page,
    evidence: {
      verifiedAt: new Date().toISOString(),
      packageId: state.packageId,
    },
  };
}

// Explicit opt-in keeps broad existing test commands from creating extra packages.
test.describe('Tender Kota Cirebon — PPK sampai e-Kontrak', () => {
  test.describe.configure({
    mode: 'serial',
    retries: 0
  });

  test('Jalankan satu tahap Tender dengan checkpoint persisten', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
    test.skip(!process.env.SPSE_TENDER_STAGE, 'Gunakan runner test:tender dengan --stage.');
    const scenario = createTenderWorkflowData();
    test.setTimeout(scenario.stageTimeoutMs);
    const stage = stageById(process.env.SPSE_TENDER_STAGE);
    const manifestFile = scenario.manifestFile;
    const state = fs.existsSync(manifestFile)
      ? JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
      : {
        packageType: 'Tender',
        baseUrl: scenario.baseUrl,
        completed: [],
        evidence: {}
      };
    assertCheckpoint(state, stage);
    for (const completedStage of state.completed) {
      assertTenderStageCompletion(completedStage, state.evidence?.[completedStage], state);
    }
    const preflight = tenderPreflight(scenario);
    if (!preflight.distinctPokja || preflight.actors.some(actor => !actor.configured)) {
      throw new Error('Kredensial enam aktor dan tiga akun Pokja berbeda wajib tersedia.');
    }
    assertTenderScenarioContext(fs.existsSync(manifestFile) ? state : null, scenario);
    state.scenarioContext = tenderScenarioContext(scenario);
    const missing = tenderStageRequirements(stage, scenario);
    if (missing.length) throw new Error(`Tahap Tender belum siap: ${missing.join('; ')}`);
    expect([scenario.baseUrl, new URL('/spse/', scenario.creationFallbackUrl).href]).toContain(state.baseUrl);
    const targetName = scenario.kuppbjName;
    if (stage.id === 'ppk' && !targetName) throw new Error('SPSE_TENDER_KUPPBJ_DISPLAY_NAME wajib diisi agar delegasi tepat sasaran.');
    let recipe;
    if (!NATIVE_TENDER_STAGES.includes(stage.id)) {
      if (!scenario.recipesFile) throw new Error('Tahap lanjutan memerlukan SPSE_TENDER_RECIPES hasil inspeksi UI Tender pada host target yang sama; belum tervalidasi live.');
      recipe = JSON.parse(fs.readFileSync(scenario.recipesFile, 'utf8'))[stage.id];
      validateRecipe(recipe);
    }
    const context = await browser.newContext({
      storageState: {
        cookies: [],
        origins: []
      },
      ignoreHTTPSErrors: true,
      timezoneId: 'Asia/Jakarta'
    });
    context.on('page', p => p.on('dialog', dialog => dialog.accept().catch(() => null)));
    const initialPage = await context.newPage();
    initialPage.on('dialog', dialog => dialog.accept().catch(() => null));
    const routeEvidence = [];
    context.on('response', response => {
      if (response.request().isNavigationRequest()) {
        const url = new URL(response.url());
        if (url.pathname.startsWith('/spse/')) routeEvidence.push({
          url: url.origin + url.pathname,
          status: response.status()
        });
      }
    });
    try {
      let page = await loginTenderActor(initialPage, stage.actor);
      if (stage.id !== 'ppk' && new URL(page.url()).origin !== new URL(state.baseUrl).origin) {
        // Continue the existing package on its configured host after login.
        page = await loginTenderAtHost(page, stage.actor, new URL('/spse/login', state.baseUrl).href);
      }
      let evidence;
      if (stage.id === 'ppk') {
        const created = await createTenderPackage({
          initialPage: page,
          scenario,
          state,
          manifestFile,
          stage,
        });
        page = created.page;
        evidence = created.evidence;
      } else if (stage.id === 'assignment') {
        const adapter = scenario.uiMode === 'new'
          ? new NewUiTenderAssignmentPage(page, state, scenario)
          : new TenderAssignmentPage(page, state, scenario);
        await adapter.open();
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
        state.tenderId = evidence.tenderId;
      } else if (stage.id === 'preparation') {
        const adapter = new TenderPreparationPage(page, state, scenario);
        evidence = await adapter.run({
          beforeMutation: async () => {
            state.inFlight = stage.id;
            saveState(manifestFile, state);
          },
          onPartial: async (key, value) => {
            state[key] = value;
            if (key === 'preparationSchedule' && value.session) {
              state.preparationScheduleSession = value.session;
            }
            delete state.inFlight;
            saveState(manifestFile, state);
          },
        });
      } else if (/^approval[123]$/.test(stage.id)) {
        const adapter = new TenderApprovalPage(page, state, scenario);
        await adapter.open();
        evidence = await adapter.approveCurrentMember(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'announcement') {
        const adapter = new TenderApprovalPage(page, state, scenario);
        await adapter.open();
        evidence = await adapter.announce(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'registration') {
        const providers = state.evidence.registration?.providers || {};
        for (const provider of scenario.providerAccounts) {
          if (providers[provider.actor]?.verifiedAfterReload) continue;
          let providerContext = context;
          let providerPage = page;
          if (provider.actor !== stage.actor) {
            providerContext = await browser.newContext({
              storageState: {
                cookies: [],
                origins: []
              },
              ignoreHTTPSErrors: true,
              timezoneId: 'Asia/Jakarta'
            });
            providerPage = await providerContext.newPage();
            await loginTenderAtHost(providerPage, provider.actor, new URL('/spse/login', state.baseUrl).href);
          }
          try {
            const adapter = new TenderProviderRegistrationPage(providerPage, state, scenario);
            const providerEvidence = await adapter.register(async () => {
              state.inFlight = stage.id;
              state.inFlightActor = provider.actor;
              saveState(manifestFile, state);
            });
            providers[provider.actor] = {
              ...providerEvidence,
              username: provider.username,
              verifiedAt: new Date().toISOString(),
            };
            state.evidence.registration = { providers };
            delete state.inFlight;
            delete state.inFlightActor;
            saveState(manifestFile, state);
          } finally {
            if (providerContext !== context) await providerContext.close();
          }
        }
        if (Object.keys(providers).length < 2
          || scenario.providerAccounts.some(provider => !providers[provider.actor]?.verifiedAfterReload)) {
          throw new Error('Pendaftaran Tender belum terverifikasi untuk seluruh akun penyedia QA.');
        }
        evidence = { providers };
      } else if (stage.id === 'clarification' || stage.id === 'qualificationClarification') {
        const adapter = new TenderClarificationPage(page, state, scenario);
        evidence = await adapter.run(stage.id === 'qualificationClarification'
          ? {
            scheduleKey: 'qualificationClarification',
            fallbackIndex: 2,
            phase: 'kualifikasi'
          }
          : {
            scheduleKey: 'clarification',
            fallbackIndex: 2,
            phase: 'pengadaan'
          });
      } else if (/^qualificationSubmission[123]$/.test(stage.id)) {
        if (!state.tenderId || !state.packageName) {
          throw new Error('Identitas Tender belum tersedia untuk pengiriman kualifikasi penyedia.');
        }
        const tenderUrl = new URL(`/spse/lelang/${state.tenderId}`, state.baseUrl);
        if (tenderUrl.origin !== new URL(state.baseUrl).origin) {
          throw new Error('Rute kualifikasi bukan berasal dari host Tender QA yang dipilih.');
        }
        await new TenderOfferPage(page, state, scenario, stage.actor).alignOfferScheduleClock(tenderUrl.href, 'qualificationSubmission');
        await page.goto(tenderUrl.href, { waitUntil: 'domcontentloaded' });
        if (new URL(page.url()).pathname !== tenderUrl.pathname) {
          throw new Error('Server tidak membuka detail Tender exact untuk pengiriman kualifikasi.');
        }
        await page.getByText(state.packageName, { exact: false }).first().waitFor({
          state: 'visible',
          timeout: 20000
        }).catch(() => null);
        const tenderDetailText = (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
        if (!tenderDetailText.includes(state.packageName)) {
          throw new Error('Nama paket pada detail Tender tidak cocok dengan manifest QA.');
        }
        const offerPage = new ProviderOfferPage(page);
        const statusBefore = await offerPage.readQualificationStatus();
        let statusAfter = statusBefore;
        let reconciledFromServer = offerPage.hasQualificationBeenSent(statusBefore);
        let qualificationResult;
        if (!reconciledFromServer) {
          await offerPage.openQualificationFromPackage();
          state.inFlight = stage.id;
          state.inFlightActor = stage.actor;
          saveState(manifestFile, state);
          qualificationResult = await offerPage.fillAndSendQualification(scenario.providerQualification);
          await page.goto(tenderUrl.href, { waitUntil: 'domcontentloaded' });
          statusAfter = await offerPage.assertQualificationSent();
        }
        evidence = {
          actor: stage.actor,
          tenderId: state.tenderId,
          statusBefore,
          statusAfter,
          reconciledFromServer,
          ...(qualificationResult ? {
            selections: qualificationResult.selections,
            upload: qualificationResult.upload,
          } : {}),
        };
      } else if (/^(?:offer|offerFile2_)[123]$/.test(stage.id)) {
        const adapter = new TenderOfferPage(page, state, scenario, stage.actor);
        const mode = /^offerFile2_/.test(stage.id)
          ? 'file2'
          : (stage.scheduleKey === 'offerFile1' ? 'file1' : 'full');
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          state.inFlightActor = stage.actor;
          saveState(manifestFile, state);
        }, {
          mode,
          scheduleKey: stage.scheduleKey || (mode === 'file1' ? 'offerFile1' : mode === 'file2' ? 'offerFile2' : 'offerSubmission'),
          reauthenticate: async currentPage => loginTenderAtHost(
            currentPage,
            stage.actor,
            new URL('/spse/login', state.baseUrl).href,
          ),
        });
        page = adapter.page;
      } else if (stage.id === 'opening') {
        const adapter = new TenderOpeningPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        }, {
          scheduleKey: stage.scheduleKey || 'opening',
          fallbackIndex: 4,
        });
      } else if (stage.id === 'qualificationEvaluation') {
        const adapter = new TenderEvaluationPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        }, {
          scheduleKey: 'qualificationEvaluation',
          fallbackIndex: 4,
          sectionKeys: ['qualification'],
        });
      } else if (stage.id === 'qualificationProof') {
        const adapter = new TenderQualificationPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        }, {
          scheduleKey: 'qualificationProof',
          fallbackIndex: 5,
        });
      } else if (stage.id === 'evaluation') {
        const adapter = new TenderEvaluationPage(page, state, scenario);
        const isFile1Evaluation = stage.scheduleKey === 'file1Evaluation';
        const isPasca2File = scenario.scenarioKey === 'cirebon-pasca-2file';
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        }, {
          scheduleKey: stage.scheduleKey || 'evaluation',
          fallbackIndex: isPasca2File ? 4 : (isFile1Evaluation ? 12 : 5),
          sectionKeys: isFile1Evaluation
            ? (isPasca2File ? ['administration', 'qualification', 'technical'] : ['administration', 'technical'])
            : null,
        });
      } else if (stage.id === 'file2Evaluation') {
        const markInFlight = async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        };
        const openingAdapter = new TenderOpeningPage(page, state, scenario);
        const openingEvidence = await openingAdapter.run(markInFlight, {
          scheduleKey: stage.scheduleKey || 'file2Evaluation',
          fallbackIndex: 16,
          targetDocTypes: ['PRICE'],
        });
        const evalAdapter = new TenderEvaluationPage(page, state, scenario);
        const evalEvidence = await evalAdapter.run(markInFlight, {
          scheduleKey: stage.scheduleKey || 'file2Evaluation',
          fallbackIndex: 16,
          sectionKeys: ['price'],
        });
        evidence = {
          ...evalEvidence,
          opening: openingEvidence,
        };
      } else if (stage.id === 'qualification') {
        const adapter = new TenderQualificationPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'shortlist') {
        const adapter = new TenderShortlistPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'winner') {
        const adapter = new TenderWinnerPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'objection' || stage.id === 'prequalificationObjection') {
        const adapter = new TenderObjectionPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        }, stage.id === 'prequalificationObjection'
          ? {
            scheduleKey: 'prequalificationObjection',
            fallbackIndex: 8
          }
          : {
            scheduleKey: 'objection',
            fallbackIndex: 9
          });
      } else if (stage.id === 'negotiation') {
        const adapter = new TenderNegotiationPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'sppbj') {
        const adapter = new TenderSppbjPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else if (stage.id === 'contract') {
        const adapter = new TenderContractPage(page, state, scenario);
        evidence = await adapter.run(async () => {
          state.inFlight = stage.id;
          saveState(manifestFile, state);
        });
      } else {
        const adapter = new TenderRecipePage(page, state.baseUrl, state);
        await adapter.open(recipe);
        state.inFlight = stage.id;
        saveState(manifestFile, state);
        evidence = await adapter.run(recipe);
      }
      assertTenderStageCompletion(stage.id, evidence, state);
      delete state.retryAt;
      delete state.lastFailure;
      state.completed.push(stage.id);
      state.evidence[stage.id] = {
        ...evidence,
        verifiedAt: new Date().toISOString()
      };
      delete state.inFlight;
      delete state.inFlightActor;
      state.nextStage = stagesForScenario(scenario)[state.completed.length]?.id || null;
      saveState(manifestFile, state);
      await testInfo.attach('tender-checkpoint', {
        body: JSON.stringify(state, null, 2),
        contentType: 'application/json'
      });
    } catch (error) {
      await testInfo.attach('tender-route-evidence', {
        body: JSON.stringify(routeEvidence, null, 2),
        contentType: 'application/json'
      });
      state.lastFailure = {
        stage: stage.id,
        error: tenderFailureEvidence(error),
        at: new Date().toISOString(),
        requiresReconciliation: Boolean(state.inFlight),
        routes: routeEvidence,
      };
      state.retryAt = new Date(Date.now() + scenario.retryHours * 3600000).toISOString();
      saveState(manifestFile, state);
      throw error;
    } finally {
      await context.close();
    }
  });
});
