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

// Same canonical PPK used by the Non-Tender/OAP base fixture, including SIT's
// config fallback. Child Playwright receives the resolved actor explicitly.
process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
process.env.SPSE_TENDER_SIGNING_OTP ||= (env.SPSE_TENDER_SIGNING_OTP || '000000');
const CIREBON_CONTRACT_NUMBERS = Object.freeze({
  'cirebon-dishub': '027/KTR-QA/2026/01',
  'cirebon-2tahap': '027/KTR-QA/2026/02',
  'cirebon-barang-1file': '027/KTR-QA/2026/03',
  'cirebon-seleksi-2file': '027/KTR-QA/2026/04',
  'cirebon-pasca-2file': '027/KTR-QA/2026/05',
  'cirebon-pasca-1tahap': '027/KTR-QA/2026/06',
  'cirebon-pasca-2tahap': '027/KTR-QA/2026/07',
  'cirebon-pra-1file': '027/KTR-QA/2026/08',
  'cirebon-pra-1tahap': '027/KTR-QA/2026/09',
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
const args = process.argv.slice(2).filter(arg => !['--headed', '--force-retry'].includes(arg));
const webRoot = fileURLToPath(new URL('../', import.meta.url));
const scenario = createTenderWorkflowData();
const timingFile = process.env.SPSE_TENDER_TIMING_FILE?.trim()
  ? path.resolve(webRoot, process.env.SPSE_TENDER_TIMING_FILE.trim()) : null;
const runStartedAt = new Date().toISOString();
function saveStageTiming(label, startedAt, result) {
  const finishedAt = new Date().toISOString();
  const entry = {
    label,
    startedAt,
    finishedAt,
    durationMs: Date.parse(finishedAt) - Date.parse(startedAt),
    exitCode: result.status ?? 1,
    ...(result.signal ? { signal: result.signal } : {}),
  };
  process.stdout.write(`[Tender timing] ${JSON.stringify(entry)}\n`);
  if (!timingFile) return;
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
function assertCirebonTarget(state, { requirePackageName = false } = {}) {
  if (!isCirebonTenderScenario()) return;
  const origin = new URL(scenario.baseUrl).origin;
  if (origin !== 'https://pengadaan.eproc.dev'
    || new URL(scenario.creationFallbackUrl).origin !== origin
    || scenario.organization !== 'KOTA CIREBON'
    || scenario.workUnit !== 'DINAS PERHUBUNGAN') {
    throw new Error('Runner Cirebon mensyaratkan env pengadaan.eproc.dev, PPK Kota Cirebon, dan satker Dinas Perhubungan.');
  }
  if (state?.baseUrl && new URL(state.baseUrl).origin !== origin) {
    throw new Error(`Manifest menunjuk host berbeda (${new URL(state.baseUrl).origin}); tidak ada tahap yang dijalankan.`);
  }
  if (requirePackageName && !state && !/^\[QA\]\[IRMA\]\[Automation\]/i.test(String(scenario.packageName || ''))) {
    throw new Error('Paket baru Cirebon harus memakai nama berawalan [QA][IRMA][Automation].');
  }
}
const readState = () => fs.existsSync(scenario.manifestFile)
  ? JSON.parse(fs.readFileSync(scenario.manifestFile, 'utf8')) : null;

function executeStage(stage, mode = 'run') {
  const discover = mode === 'discover';
  const reportRoot = process.env.SPSE_RUN_REPORT_DIR?.trim();
  let specFile = 'spse/tests/e2e/tender-workflow.spec.js';
  if (mode === 'complete-winner') specFile = 'spse/tests/e2e/tender-winner-complete.spec.js';
  if (mode === 'reconcile') specFile = /^(?:offer|offerFile2_)[123]$/.test(stage.id)
    ? 'spse/tests/e2e/tender-offer-reconcile.spec.js'
    : stage.id === 'opening'
      ? 'spse/tests/e2e/tender-opening-reconcile.spec.js'
      : ['evaluation', 'qualificationEvaluation', 'file2Evaluation'].includes(stage.id)
        ? 'spse/tests/e2e/tender-evaluation-reconcile.spec.js'
        : 'spse/tests/e2e/tender-finalization-reconcile.spec.js';
  if (discover) {
    specFile = scenario.uiMode === 'new'
      ? 'spse/tests/e2e/tender-new-ui-discovery.spec.js'
      : 'spse/tests/e2e/tender-discovery.spec.js';
  }
  const startedAt = new Date().toISOString();
  const result = spawnSync(process.execPath, [
    '--loader', '../../alias-loader.mjs', '--no-warnings',
    '../../node_modules/@playwright/test/cli.js', 'test',
    specFile,
    '--project=spse', '--workers=1', '--retries=0',
    ...(headed ? ['--headed'] : []),
  ], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: {
      ...process.env,
      ...(reportRoot ? { SPSE_RUN_REPORT_DIR: path.resolve(reportRoot, `${stage?.id || 'discovery'}-${mode}`) } : {}),
      SPSE_UI_MODE: scenario.uiMode,
      SPSE_TENDER_STAGE: stage?.id || '',
      SPSE_TENDER_RECONCILE: mode === 'reconcile' ? 'true' : '',
      SPSE_TENDER_COMPLETE_WINNER: mode === 'complete-winner' ? 'true' : '',
      SPSE_TENDER_DISCOVER: discover ? 'true' : '',
      SPSE_TENDER_NEW_UI_DISCOVER: (discover && scenario.uiMode === 'new') ? 'true' : '',
      SPSE_TENDER_MANIFEST: scenario.manifestFile
    },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  saveStageTiming(`${stage?.id || 'discovery'}${mode === 'run' ? '' : `-${mode}`}`, startedAt, result);
  return result.status ?? 1;
}

const stages = stagesForScenario(scenario);
if (args.length === 1 && args[0] === '--list') {
  for (const stage of stages) process.stdout.write(`${stage.id}\t${stage.actor}\t${stage.title}\n`);
} else if (args.length === 1 && args[0] === '--status') {
  assertCirebonTarget(readState());
  assertTenderScenarioContext(readState(), scenario);
  process.stdout.write(`${JSON.stringify(nextTenderStage(readState()), null, 2)}\n`);
} else if (args.length === 1 && args[0] === '--preflight') {
  assertCirebonTarget(readState());
  const report = tenderPreflight(scenario);
  assertTenderScenarioContext(readState(), scenario);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.readyToStart) process.exitCode = 2;
} else if (args.length === 1 && args[0] === '--discover') {
  assertCirebonTarget(readState());
  const missing = tenderStageRequirements(stages[0], scenario);
  if (missing.length) throw new Error(missing.join('; '));
  process.exitCode = executeStage(null, 'discover');
} else if (args.length === 1 && args[0] === '--complete-winner') {
  const state = readState();
  assertCirebonTarget(state);
  assertTenderScenarioContext(state, scenario);
  if (nextTenderStage(state).stage?.id !== 'winner' || state.inFlight !== 'winner') {
    throw new Error('Kelanjutan pengumuman hanya untuk tahap winner inFlight yang belum selesai.');
  }
  const release = acquireTenderLock(scenario.manifestFile);
  try {
    process.exitCode = executeStage(stageById('winner'), 'complete-winner');
  } finally {
    release();
  }
} else if (args.length === 1 && args[0] === '--reconcile') {
  const state = readState();
  assertCirebonTarget(state);
  assertTenderScenarioContext(state, scenario);
  const stage = stageById(nextTenderStage(state).stage?.id);
  if (!/^(?:offer|offerFile2_)[123]$/.test(stage.id)
    && !['opening', 'evaluation', 'qualificationEvaluation', 'file2Evaluation', 'winner', 'sppbj', 'contract'].includes(stage.id)) {
    throw new Error('Rekonsiliasi otomatis tersedia untuk penawaran, pembukaan, evaluasi, dan tahap akhir Tender.');
  }
  const release = acquireTenderLock(scenario.manifestFile);
  try {
    process.exitCode = executeStage(stage, 'reconcile');
  } finally {
    release();
  }
} else {
  const resume = args.length === 0 || (args.length === 1 && args[0] === '--resume');
  const single = args.length === 2 && args[0] === '--stage';
  if (!resume && !single) throw new Error('Gunakan --resume, --status, --preflight, --discover, --reconcile, --list, atau --stage <id>.');
  if (single) stageById(args[1]);
  const state = readState();
  assertCirebonTarget(state, { requirePackageName: resume || single });
  assertTenderScenarioContext(state, scenario);
  const preflight = tenderPreflight(scenario);
  if (!preflight.distinctPokja || preflight.actors.some(actor => !actor.configured)) {
    throw new Error('Kredensial seluruh aktor dan tiga akun Pokja berbeda wajib tersedia; jalankan --preflight.');
  }
  const release = acquireTenderLock(scenario.manifestFile);
  try {
    if (forceRetry) {
      const currentState = readState();
      if (currentState?.inFlight) {
        throw new Error(`Tahap ${currentState.inFlight} masih inFlight; rekonsiliasi hasil server sebelum --force-retry.`);
      }
      if (currentState?.retryAt) {
        delete currentState.retryAt;
        saveState(scenario.manifestFile, currentState);
      }
    }
    for (; ;) {
      const next = nextTenderStage(readState());
      if (next.status !== 'READY') {
        process.stdout.write(`${JSON.stringify(next, null, 2)}\n`);
        if (next.status === 'RECONCILE') process.exitCode = 2;
        break;
      }
      if (single && next.stage.id !== args[1]) throw new Error(`Tahap berikutnya adalah ${next.stage.id}; tidak boleh melewati atau mengulang tahap.`);
      const missing = tenderStageRequirements(next.stage, scenario);
      if (missing.length) {
        process.stderr.write(`Tahap ${next.stage.id} belum siap: ${missing.join('; ')}.\n`);
        process.exitCode = 2;
        break;
      }
      const code = executeStage(next.stage);
      if (code !== 0) {
        process.exitCode = code;
        break;
      }
      if (!readState()?.completed.includes(next.stage.id)) throw new Error('Proses selesai tanpa checkpoint; tidak boleh menganggap tahap berhasil.');
      if (single) break;
    }
  } finally {
    release();
  }
}
