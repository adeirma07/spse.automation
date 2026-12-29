import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor, loginTenderAtHost } from '../../tender/session.js';
import { ProviderOfferPage } from '../../pom/paket/provider-offer.page.js';
import { TenderOfferPage } from '../../tender/offer.page.js';
import { tenderFailureEvidence } from '../../tender/failure-evidence.js';
import { assertTenderStageCompletion } from '../../tender/completion.js';
import { tenderScenarioContext, assertTenderScenarioContext } from '../../tender/scenario-context.js';
import { tenderPreflight, tenderStageRequirements } from '../../tender/preflight.js';
import {
  stagesForScenario, stageById, assertCheckpoint, saveState
} from '../../tender/workflow.js';

const BATCHES = Object.freeze({
  qualification: { stageIds: ['qualificationSubmission1', 'qualificationSubmission2', 'qualificationSubmission3'], },
  offer: { stageIds: ['offer1', 'offer2', 'offer3'], },
});

class PrealignedTenderOfferPage extends TenderOfferPage {
  constructor(page, state, scenario, actor, clockAlignment) {
    super(page, state, scenario, actor);
    this.prealignedClock = clockAlignment;
  }

  async alignOfferScheduleClock() {
    if (!this.prealignedClock) throw new Error('Clock batch belum diselaraskan oleh coordinator.');
    return {
      ...this.prealignedClock,
      clockAdjusted: false,
      clockAlignmentSource: 'parallel-coordinator',
    };
  }
}

function compact(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function assertQualificationBatchEvidence(stageId, evidence, state) {
  const expectedActor = stageById(stageId).actor;
  if (evidence?.actor !== expectedActor || evidence?.tenderId !== state.tenderId
    || evidence?.verifiedAfterReload !== true
    || !/Status\s*:\s*(?:Sudah\s+dikirim|Terkirim|Dikirim)/i.test(evidence.statusAfter)
    || !/(Lihat Data|Ubah Data|Batal Kirim)/i.test(evidence.statusAfter)) {
    throw new Error(`Bukti server kualifikasi ${expectedActor} belum terverifikasi setelah reload.`);
  }
}

async function createProviderSession(browser, scenario, state, provider) {
  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: []
    },
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta',
  });
  try {
    const initialPage = await context.newPage();
    initialPage.on('dialog', dialog => dialog.accept().catch(() => null));
    let page = await loginTenderActor(initialPage, provider.actor);
    if (new URL(page.url()).origin !== new URL(state.baseUrl).origin) {
      page = await loginTenderAtHost(page, provider.actor, new URL('/spse/login', state.baseUrl).href);
    }
    return {
      provider,
      context,
      page
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function submitQualification(session, state, scenario) {
  const { provider, page } = session;
  const tenderUrl = new URL(`/spse/lelang/${state.tenderId}`, state.baseUrl);
  await page.goto(tenderUrl.href, { waitUntil: 'domcontentloaded' });
  if (new URL(page.url()).pathname !== tenderUrl.pathname) {
    throw new Error(`${provider.actor}: server tidak membuka detail Tender exact.`);
  }
  if (!compact(await page.locator('body').innerText()).includes(state.packageName)) {
    throw new Error(`${provider.actor}: nama paket pada detail Tender tidak cocok dengan manifest.`);
  }

  const offerPage = new ProviderOfferPage(page);
  const statusBefore = await offerPage.readQualificationStatus();
  let selections;
  let upload;
  if (!offerPage.hasQualificationBeenSent(statusBefore)) {
    await offerPage.openQualificationFromPackage();
    ({ selections, upload } = await offerPage.fillAndSendQualification(scenario.providerQualification));
  }

  await page.goto(tenderUrl.href, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const statusAfter = await offerPage.assertQualificationSent();
  const evidence = {
    actor: provider.actor,
    tenderId: state.tenderId,
    statusBefore,
    statusAfter,
    reconciledFromServer: !selections,
    verifiedAfterReload: true,
    ...(selections ? {
      selections,
      upload
    } : {}),
  };
  assertQualificationBatchEvidence(`qualificationSubmission${provider.actor === 'provider' ? '1' : provider.actor.slice(-1)}`, evidence, state);
  return evidence;
}

async function submitOffer(session, state, scenario, clockAlignment) {
  const { provider, page } = session;
  const evidence = await new PrealignedTenderOfferPage(page, state, scenario, provider.actor, clockAlignment).run(async () => {
    // The batch marker is persisted once by the coordinator before any provider can mutate SPSE.
  });
  assertTenderStageCompletion(`offer${provider.actor === 'provider' ? '1' : provider.actor.slice(-1)}`, evidence, state);
  if (evidence.clockAlignment?.clockAlignmentSource !== 'parallel-coordinator') {
    throw new Error(`${provider.actor}: clock penawaran tidak memakai hasil penyelarasan coordinator.`);
  }
  return evidence;
}

test.describe('Tender — batch paralel penyedia QA (opt-in)', () => {
  test.describe.configure({
    mode: 'serial',
    retries: 0
  });

  test('Kirim satu batch untuk tiga akun penyedia dengan verifikasi server', { tag: ['@QA-T2', '@e2e', '@feature:parallel-providers'] }, async ({ browser }, testInfo) => {
    const kind = process.env.SPSE_TENDER_PARALLEL_KIND;
    const batch = BATCHES[kind];
    if (!batch) {
      test.skip(true, 'Gunakan runner test:tender:parallel untuk memilih batch penyedia.');
      return;
    }

    const scenario = createTenderWorkflowData();
    test.setTimeout(Math.max(scenario.stageTimeoutMs, 20 * 60 * 1000));
    const manifestFile = scenario.manifestFile;
    if (!fs.existsSync(manifestFile)) throw new Error('Manifest Tender belum tersedia untuk batch provider.');
    const state = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    const firstStage = stageById(batch.stageIds[0]);
    const resumingBatch = state.inFlight === firstStage.id && state.providerParallel?.kind === kind;
    if (state.inFlight && !resumingBatch) {
      throw new Error(`Tahap ${state.inFlight} masih inFlight dan bukan batch ${kind}; rekonsiliasi dahulu.`);
    }
    const checkpointForValidation = { ...state };
    delete checkpointForValidation.inFlight;
    delete checkpointForValidation.inFlightActor;
    assertCheckpoint(checkpointForValidation, firstStage);
    for (const completedStage of state.completed) {
      assertTenderStageCompletion(completedStage, state.evidence?.[completedStage], state);
    }

    const providers = scenario.providerAccounts || [];
    if (providers.length !== 3 || new Set(providers.map(provider => provider.username?.toLowerCase())).size !== 3) {
      throw new Error('Batch paralel memerlukan tepat tiga akun penyedia dengan username berbeda.');
    }
    const providerStages = batch.stageIds.map(stageById);
    for (const stage of providerStages) {
      const missing = tenderStageRequirements(stage, scenario);
      if (missing.length) throw new Error(`Tahap ${stage.id} belum siap: ${missing.join('; ')}`);
    }
    const preflight = tenderPreflight(scenario);
    if (!preflight.distinctPokja || preflight.actors.some(actor => !actor.configured)) {
      throw new Error('Preflight aktor Tender belum lulus.');
    }
    assertTenderScenarioContext(state, scenario);
    state.scenarioContext = tenderScenarioContext(scenario);
    if (!state.tenderId || !state.packageName || !state.baseUrl) {
      throw new Error('Identitas Tender belum lengkap di manifest.');
    }

    state.inFlight = firstStage.id;
    state.inFlightActor = 'provider-batch-3';
    const previousFailure = resumingBatch ? state.lastFailure : undefined;
    state.evidence ||= {};
    state.providerParallel = {
      ...(state.providerParallel?.kind === kind ? state.providerParallel : {}),
      kind,
      actors: providers.map(provider => provider.actor),
      startedAt: state.providerParallel?.startedAt || new Date().toISOString(),
      resumedAt: resumingBatch ? new Date().toISOString() : undefined,
      previousFailure,
      results: state.providerParallel?.results || {},
    };
    delete state.lastFailure;
    delete state.retryAt;
    saveState(manifestFile, state);

    const sessionsSettled = await Promise.allSettled(providers.map(provider => createProviderSession(browser, scenario, state, provider)));
    const sessions = sessionsSettled.filter(result => result.status === 'fulfilled').map(result => result.value);
    try {
      const setupFailures = sessionsSettled
        .map((result, index) => result.status === 'rejected'
          ? `${providers[index].actor}: ${tenderFailureEvidence(result.reason).message}` : null)
        .filter(Boolean);
      if (setupFailures.length) throw new Error(`Login paralel penyedia gagal: ${setupFailures.join(' | ')}`);

      const tenderUrl = new URL(`/spse/lelang/${state.tenderId}`, state.baseUrl);
      const alignment = await new TenderOfferPage(sessions[0].page, state, scenario, sessions[0].provider.actor)
        .alignOfferScheduleClock(tenderUrl.href);
      state.providerParallel.clockAlignment = alignment;
      saveState(manifestFile, state);

      const worker = kind === 'qualification' ? submitQualification : submitOffer;
      const settled = await Promise.allSettled(sessions.map(session => worker(session, state, scenario, alignment)));
      const results = {};
      const failures = [];
      settled.forEach((result, index) => {
        const actor = providers[index].actor;
        if (result.status === 'fulfilled') {
          results[actor] = {
            status: 'verified',
            evidence: result.value
          };
        } else {
          results[actor] = {
            status: 'failed',
            failure: tenderFailureEvidence(result.reason)
          };
          failures.push(`${actor}: ${results[actor].failure.message}`);
        }
      });
      state.providerParallel.results = {
        ...state.providerParallel.results,
        ...results
      };
      state.providerParallel.finishedAt = new Date().toISOString();
      if (failures.length) {
        state.lastFailure = {
          stage: firstStage.id,
          error: {
            name: 'ParallelProviderBatchError',
            message: failures.join(' | ').slice(0, 6000)
          },
          at: new Date().toISOString(),
          requiresReconciliation: true,
        };
        saveState(manifestFile, state);
        throw new Error(`Batch paralel belum lengkap; hasil server parsial disimpan dan tidak ada batch lanjutan: ${failures.join(' | ')}`);
      }

      for (let index = 0; index < providerStages.length; index++) {
        const stage = providerStages[index];
        const actor = providers[index].actor;
        const evidence = results[actor].evidence;
        if (kind === 'qualification') assertQualificationBatchEvidence(stage.id, evidence, state);
        else assertTenderStageCompletion(stage.id, evidence, state);
        state.evidence[stage.id] = {
          ...evidence,
          verifiedAt: new Date().toISOString()
        };
        state.completed.push(stage.id);
      }
      state.providerParallelHistory ||= [];
      state.providerParallelHistory.push({
        kind,
        actors: providers.map(provider => provider.actor),
        startedAt: state.providerParallel.startedAt,
        finishedAt: state.providerParallel.finishedAt,
        clockAlignment: alignment,
      });
      delete state.providerParallel;
      delete state.inFlight;
      delete state.inFlightActor;
      delete state.lastFailure;
      delete state.retryAt;
      state.nextStage = stagesForScenario(scenario)[state.completed.length]?.id || null;
      saveState(manifestFile, state);
      await testInfo.attach('tender-parallel-checkpoint', {
        body: JSON.stringify(state, null, 2),
        contentType: 'application/json',
      });
      expect(state.completed.slice(-providerStages.length)).toEqual(batch.stageIds);
    } catch (error) {
      if (!state.lastFailure) {
        state.lastFailure = {
          stage: firstStage.id,
          error: tenderFailureEvidence(error),
          at: new Date().toISOString(),
          requiresReconciliation: Boolean(state.inFlight),
        };
      }
      saveState(manifestFile, state);
      throw error;
    } finally {
      await Promise.all(sessions.map(session => session.context.close().catch(() => null)));
    }
  });
});
