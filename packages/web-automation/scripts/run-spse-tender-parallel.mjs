import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { env } from '../../common-module/config/index.js';
import {
  stagesForScenario, saveState, stageById
} from '../spse/tender/workflow.js';
import { isCirebonTenderScenario } from '../spse/tender/accounts.js';
import { nextTenderStage, acquireTenderLock } from '../spse/tender/resume.js';
import { createTenderWorkflowData } from '../spse/fixtures/data/tender-workflow.data.js';
import { tenderPreflight, tenderStageRequirements } from '../spse/tender/preflight.js';
import { assertTenderScenarioContext } from '../spse/tender/scenario-context.js';

process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
process.env.SPSE_TENDER_SIGNING_OTP ||= env.SPSE_TENDER_SIGNING_OTP || '000000';
const CIREBON_CONTRACT_NUMBERS = Object.freeze({
  'cirebon-dishub': '027/KTR-QA/2026/01',
  'cirebon-2tahap': '027/KTR-QA/2026/02',
  'cirebon-barang-1file': '027/KTR-QA/2026/03',
  'cirebon-seleksi-2file': '027/KTR-QA/2026/04',
});

if (isCirebonTenderScenario()) {
  process.env.SPSE_UKPBJ_ORGANIZATION = 'KOTA CIREBON';
  process.env.SPSE_POKJA_ORGANIZATION = 'KOTA CIREBON';
  process.env.SPSE_PPK_ORGANIZATION = 'KOTA CIREBON';
  process.env.SPSE_PPK_WORK_UNIT = 'DINAS PERHUBUNGAN';
  process.env.SPSE_TENDER_CONTRACT_NUMBER ||= CIREBON_CONTRACT_NUMBERS[process.env.SPSE_TENDER_SCENARIO] || '027/KTR-QA/2026/01';
}

const headed = process.argv.includes('--headed');
const forceRetry = process.argv.includes('--force-retry');
const completeWinner = process.argv.includes('--complete-winner');
const args = process.argv.slice(2).filter(arg => !['--headed', '--force-retry', '--complete-winner'].includes(arg));
const webRoot = fileURLToPath(new URL('../', import.meta.url));
const scenario = createTenderWorkflowData();
const timingFile = process.env.SPSE_TENDER_TIMING_FILE?.trim()
  ? path.resolve(webRoot, process.env.SPSE_TENDER_TIMING_FILE.trim()) : null;
const runStartedAt = new Date().toISOString();
const stableManifestFile = scenario.manifestFile;
scenario.manifestFile = process.env.SPSE_TENDER_PARALLEL_MANIFEST?.trim()
  ? path.resolve(webRoot, process.env.SPSE_TENDER_PARALLEL_MANIFEST.trim())
  : stableManifestFile.replace(/\.json$/i, '.parallel.json');
if (scenario.manifestFile === stableManifestFile) {
  throw new Error('Manifest paralel harus berbeda dari manifest Tender stabil.');
}
const readState = () => fs.existsSync(scenario.manifestFile)
  ? JSON.parse(fs.readFileSync(scenario.manifestFile, 'utf8')) : null;
const playwrightCli = fileURLToPath(new URL('../../../node_modules/@playwright/test/cli.js', import.meta.url));
const PARALLEL_BATCHES = Object.freeze({
  qualification: ['qualificationSubmission1', 'qualificationSubmission2', 'qualificationSubmission3'],
  offer: ['offer1', 'offer2', 'offer3'],
});

function ensureParallelRunIsSafe(state = readState()) {
  const origin = new URL(scenario.baseUrl).origin;
  if (origin !== 'https://pengadaan.eproc.dev') {
    throw new Error(`Runner paralel hanya diizinkan pada env QA https://pengadaan.eproc.dev; target saat ini ${origin}.`);
  }
  if (new URL(scenario.creationFallbackUrl).origin !== origin
    || scenario.organization !== 'KOTA CIREBON'
    || scenario.workUnit !== 'DINAS PERHUBUNGAN') {
    throw new Error('Runner paralel Cirebon mensyaratkan fallback dan profil PPK pada env Kota Cirebon yang sama.');
  }
  if (state?.baseUrl && new URL(state.baseUrl).origin !== origin) {
    throw new Error(`Manifest menunjuk host berbeda (${new URL(state.baseUrl).origin}); tidak ada tahap yang dijalankan.`);
  }
  const providers = scenario.providerAccounts || [];
  if (providers.length !== 3 || new Set(providers.map(provider => provider.username?.toLowerCase())).size !== 3) {
    throw new Error('Runner paralel memerlukan tepat tiga akun penyedia QA dengan username berbeda.');
  }
  const packageName = state?.packageName || scenario.packageName;
  if (!/^\[QA\]\[IRMA\]\[Automation\]/i.test(String(packageName || ''))) {
    throw new Error('Nama paket QA harus diawali [QA][IRMA][Automation]. Atur SPSE_TENDER_PACKAGE_NAME sebelum run baru.');
  }
  assertTenderScenarioContext(state, scenario);
}

function execute(stage, kind = null, mode = 'run') {
  const batch = Boolean(kind);
  const reportRoot = process.env.SPSE_RUN_REPORT_DIR?.trim();
  const stageName = batch ? `${kind}-parallel` : `${stage.id}${mode === 'run' ? '' : `-${mode}`}`;
  let specFile = batch
    ? 'spse/tests/e2e/tender-provider-parallel.spec.js'
    : 'spse/tests/e2e/tender-workflow.spec.js';
  if (mode === 'reconcile') {
    specFile = /^offer[123]$/.test(stage.id) ? 'spse/tests/e2e/tender-offer-reconcile.spec.js'
      : stage.id === 'opening' ? 'spse/tests/e2e/tender-opening-reconcile.spec.js'
        : 'spse/tests/e2e/tender-finalization-reconcile.spec.js';
  } else if (mode === 'complete-winner') {
    specFile = 'spse/tests/e2e/tender-winner-complete.spec.js';
  }
  const startedAt = new Date().toISOString();
  const result = spawnSync(process.execPath, [
    '--loader', '../../alias-loader.mjs', '--no-warnings',
    playwrightCli, 'test',
    specFile,
    '--project=spse', '--workers=1', '--retries=0',
    ...(headed ? ['--headed'] : []),
  ], {
    cwd: webRoot,
    env: {
      ...process.env,
      ...(reportRoot ? { SPSE_RUN_REPORT_DIR: path.resolve(reportRoot, stageName) } : {}),
      SPSE_UI_MODE: scenario.uiMode,
      SPSE_TENDER_STAGE: batch ? '' : stage.id,
      SPSE_TENDER_PARALLEL_KIND: kind || '',
      SPSE_TENDER_RECONCILE: mode === 'reconcile' ? 'true' : '',
      SPSE_TENDER_COMPLETE_WINNER: mode === 'complete-winner' ? 'true' : '',
      SPSE_TENDER_MANIFEST: scenario.manifestFile,
    },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  const finishedAt = new Date().toISOString();
  const entry = {
    label: stageName,
    startedAt,
    finishedAt,
    durationMs: Date.parse(finishedAt) - Date.parse(startedAt),
    exitCode: result.status ?? 1,
    ...(result.signal ? { signal: result.signal } : {}),
  };
  process.stdout.write(`[Tender timing] ${JSON.stringify(entry)}\n`);
  if (timingFile) {
    const report = fs.existsSync(timingFile)
      ? JSON.parse(fs.readFileSync(timingFile, 'utf8'))
      : {
        scenario: scenario.id,
        targetOrigin: new URL(scenario.baseUrl).origin,
        organization: scenario.organization,
        workUnit: scenario.workUnit,
        rupWorkUnit: scenario.rupWorkUnit,
        invocationStartedAt: runStartedAt,
        stages: [],
      };
    report.stages.push(entry);
    report.lastUpdatedAt = finishedAt;
    fs.mkdirSync(path.dirname(timingFile), { recursive: true });
    fs.writeFileSync(timingFile, `${JSON.stringify(report, null, 2)}\n`);
  }
  return result.status ?? 1;
}

function assertPreflight() {
  const report = tenderPreflight(scenario);
  if (!report.distinctPokja || report.actors.some(actor => !actor.configured)) {
    throw new Error('Kredensial semua aktor dan tiga akun Pokja harus lulus preflight.');
  }
  const providers = scenario.providerAccounts || [];
  if (providers.length !== 3 || new Set(providers.map(provider => provider.username?.toLowerCase())).size !== 3) {
    throw new Error('Runner paralel memerlukan tepat tiga akun penyedia QA dengan username berbeda.');
  }
  return report;
}

function batchKindForStage(stageId) {
  if (stageId === 'qualificationSubmission1') return 'qualification';
  if (stageId === 'offer1') return 'offer';
  return null;
}

function acquireParallelRunLocks() {
  const releases = [];
  try {
    releases.push(acquireTenderLock(scenario.manifestFile));
    releases.push(acquireTenderLock(stableManifestFile));
    return () => {
      for (const release of releases.reverse()) release();
    };
  } catch (error) {
    for (const release of releases.reverse()) release();
    throw error;
  }
}

function runBatch(kind) {
  const code = execute(null, kind);
  if (code !== 0) return code;
  const state = readState();
  const expected = PARALLEL_BATCHES[kind];
  if (!expected.every(id => state?.completed.includes(id))) {
    throw new Error(`Batch ${kind} keluar tanpa checkpoint server untuk ketiga penyedia.`);
  }
  return 0;
}

function help() {
  process.stdout.write([
    'Gunakan --resume, --status, --preflight, --reconcile, --complete-winner, --list, atau --stage <id>.',
    'Tahap qualificationSubmission1 dan offer1 menjalankan ketiga akun provider secara paralel.',
    'Manifest default terpisah dengan akhiran .parallel.json; gunakan SPSE_TENDER_PARALLEL_MANIFEST untuk mengubah lokasinya.',
  ].join('\n') + '\n');
}

if (args.length === 1 && args[0] === '--list') {
  for (const stage of stagesForScenario()) process.stdout.write(`${stage.id}\t${stage.actor}\t${stage.title}\n`);
} else if (args.length === 1 && args[0] === '--status') {
  ensureParallelRunIsSafe();
  process.stdout.write(`${JSON.stringify(nextTenderStage(readState()), null, 2)}\n`);
} else if (args.length === 1 && args[0] === '--preflight') {
  ensureParallelRunIsSafe();
  const report = assertPreflight();
  process.stdout.write(`${JSON.stringify({
    ...report,
    targetOrigin: new URL(scenario.baseUrl).origin,
    manifestFile: scenario.manifestFile
  }, null, 2)}\n`);
  if (!report.readyToStart) process.exitCode = 2;
} else if (args.length === 1 && args[0] === '--reconcile') {
  ensureParallelRunIsSafe();
  const state = readState();
  const stage = stageById(nextTenderStage(state).stage?.id);
  if (!/^offer[123]$/.test(stage.id) && !['opening', 'winner', 'sppbj', 'contract'].includes(stage.id)) {
    throw new Error('Rekonsiliasi otomatis tersedia untuk penawaran, pembukaan, dan tahap akhir Tender.');
  }
  const release = acquireParallelRunLocks();
  try {
    process.exitCode = execute(stage, null, 'reconcile');
  } finally {
    release();
  }
} else if (completeWinner && args.length === 0) {
  ensureParallelRunIsSafe();
  const state = readState();
  const next = nextTenderStage(state);
  if (state?.inFlight !== 'winner' || next.stage?.id !== 'winner') {
    throw new Error('Kelanjutan BAHP hanya boleh dijalankan saat tahap winner masih inFlight.');
  }
  const release = acquireParallelRunLocks();
  try {
    process.exitCode = execute(stageById('winner'), null, 'complete-winner');
  } finally {
    release();
  }
} else if (args.length === 0 || (args.length === 1 && ['--resume', '--force-retry'].includes(args[0]))) {
  ensureParallelRunIsSafe();
  assertPreflight();
  const release = acquireParallelRunLocks();
  try {
    if (forceRetry) {
      const state = readState();
      if (state?.inFlight) throw new Error(`Tahap ${state.inFlight} masih inFlight; rekonsiliasi server sebelum retry.`);
      if (state?.retryAt) {
        delete state.retryAt;
        saveState(scenario.manifestFile, state);
      }
    }
    for (;;) {
      const state = readState();
      const unfinishedBatch = Object.entries(PARALLEL_BATCHES).find(([kind, stageIds]) =>
        state?.providerParallel?.kind === kind && state.inFlight === stageIds[0]);
      if (unfinishedBatch) {
        const code = runBatch(unfinishedBatch[0]);
        if (code !== 0) {
          process.exitCode = code;
          break;
        }
        continue;
      }

      const next = nextTenderStage(state);
      if (next.status !== 'READY') {
        process.stdout.write(`${JSON.stringify(next, null, 2)}\n`);
        if (next.status === 'RECONCILE') process.exitCode = 2;
        break;
      }
      const missing = tenderStageRequirements(next.stage, scenario);
      if (missing.length) {
        process.stderr.write(`Tahap ${next.stage.id} belum siap: ${missing.join('; ')}.\n`);
        process.exitCode = 2;
        break;
      }
      const kind = batchKindForStage(next.stage.id);
      const code = kind ? runBatch(kind) : execute(next.stage);
      if (code !== 0) {
        process.exitCode = code;
        break;
      }
      if (!readState()?.completed.includes(next.stage.id)) {
        throw new Error(`Proses selesai tanpa checkpoint untuk ${next.stage.id}.`);
      }
    }
  } finally {
    release();
  }
} else if (args.length === 2 && args[0] === '--stage') {
  ensureParallelRunIsSafe();
  assertPreflight();
  const requested = stageById(args[1]);
  const release = acquireParallelRunLocks();
  try {
    const next = nextTenderStage(readState());
    const state = readState();
    const resumableBatch = Object.entries(PARALLEL_BATCHES).find(([kind, stageIds]) =>
      state?.providerParallel?.kind === kind && state.inFlight === stageIds[0]);
    if (resumableBatch && requested.id === PARALLEL_BATCHES[resumableBatch[0]][0]) {
      process.exitCode = runBatch(resumableBatch[0]);
    } else if (next.status !== 'READY' || next.stage.id !== requested.id) {
      throw new Error(`Tahap berikutnya harus ${next.stage?.id || next.status}; tidak boleh melewati checkpoint.`);
    } else {
      const kind = batchKindForStage(requested.id);
      if (!kind) {
        const missing = tenderStageRequirements(requested, scenario);
        if (missing.length) throw new Error(`Tahap ${requested.id} belum siap: ${missing.join('; ')}`);
      }
      const code = kind ? runBatch(kind) : execute(requested);
      if (code !== 0) process.exitCode = code;
      else if (!readState()?.completed.includes(requested.id)) throw new Error(`Proses selesai tanpa checkpoint untuk ${requested.id}.`);
    }
  } finally {
    release();
  }
} else {
  help();
  process.exitCode = 2;
}
