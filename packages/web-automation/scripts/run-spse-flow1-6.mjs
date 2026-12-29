import { assertManifestEnvironment } from '../spse/utils/manifest-environment.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatPlaywrightCommand, runPlaywrightSpecs } from './lib/playwright-runner.mjs';
import { env } from '../../common-module/config/index.js';
import { readPackageManifest } from '../spse/utils/package-manifest.js';
import {
  buildSessionEnvironment,
  parsePrivateSession,
  runFlowPreflight,
} from '../spse/utils/flow1-6-preflight.js';
import {
  assertFlowStartStatus,
  FLOW6_SPEC_BATCHES,
  resolveResumeFlow,
  usesTrainingSession,
} from '../spse/utils/flow1-6-runner-gates.js';
import {
  acquireTrainingSessionLock,
  releaseTrainingSessionLock,
} from '../spse/utils/training-session-lock.js';
import {
  createFlowRunReport,
  finalizeFlowRunReport,
  updateFlowRunReport,
} from '../spse/utils/flow-run-report.js';

const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const repoRoot = path.resolve(packageDir, '../..');
const sessionLockDir = path.resolve(
  packageDir,
  'spse/runtime/session-locks'
);
const qaRunRoot = path.resolve(repoRoot, 'outputs/qa-runs');

const flows = [
  {
    number: 1,
    name: 'PPK membuat paket',
    expectedStatus: 'SENT_TO_UKPBJ',
    specs: [
      'spse/tests/e2e/create-health-construction-non-tender.spec.js',
    ],
  },
  {
    number: 2,
    name: 'Kepala UKPBJ mengirim paket ke Pokja',
    expectedStatus: 'SENT_TO_POKJA',
    specs: [
      'spse/tests/e2e/approve-health-construction-ukpbj.spec.js',
    ],
  },
  {
    number: 3,
    name: 'Tiga anggota Pokja menyetujui paket',
    expectedStatus: 'POKJA_APPROVED',
    specs: [
      'spse/tests/e2e/approve-non-tender-pokja.spec.js',
    ],
  },
  {
    number: 4,
    name: 'Penyedia menerima paket',
    expectedStatus: 'ACCEPTED_BY_PROVIDER',
    specs: [
      'spse/tests/e2e/accept-non-tender-provider.spec.js',
    ],
  },
  {
    number: 5,
    name: 'Pemberian Penjelasan',
    expectedStatus: 'FLOW5_EXPLANATION_COMPLETED',
    specs: [
      'spse/tests/e2e/flow5-explanation.spec.js',
    ],
  },
  {
    number: 6,
    name: 'Upload Dokumen Penawaran',
    expectedStatus: 'FLOW6_SUBMISSION_COMPLETED',
    specs: [
      'spse/tests/e2e/flow6-qualification.spec.js',
      'spse/tests/e2e/flow6-offer.spec.js',
    ],
    // Playwright mengurutkan file dalam satu invocation. Pisahkan batch agar
    // qualification selalu selesai sebelum spec offer membaca status manifest.
    batches: FLOW6_SPEC_BATCHES,
  },
];

function printHelp() {
  process.stdout.write(`
Menjalankan Flow 1-6 SPSE secara berurutan dan deterministik.

Usage:
  npm run test:spse:flow1-6 -- [options]  # dari root repository
  npm run test:flow1-6 -- [options]       # dari workspace web-automation

Options:
  --from <1-6>       Mulai dari flow tertentu (default: 1)
  --to <1-6>         Berhenti pada flow tertentu (default: 6)
  --manifest <path>  Path manifest bersama Flow 1-6
  --resume           Tentukan flow lanjutan otomatis dari status manifest
  --session <id|30-39>  Sesi privat untuk Flow 4-6 (default: 30)
  --preflight        Jalankan pemeriksaan awal tanpa menjalankan Flow
  --headed           Tampilkan browser
  --dry-run          Tampilkan urutan tanpa menjalankan test
  --help, -h         Tampilkan bantuan

Contoh:
  npm run test:spse:flow1-6 -- --headed
  npm run test:spse:flow1-6 -- --preflight --session 30
  npm run test:spse:flow1-6 -- --resume --manifest /tmp/paket.json
  npm run test:spse:flow1-6 -- --from 3 --to 6 --manifest /tmp/paket.json

Catatan:
  - Runner selalu memakai --project=spse --workers=1 --retries=0.
  - CLI memakai sesi privat 30-39 secara konsisten pada Flow 4-6.
  - Flow 1 memakai skenario Dinas Kesehatan/Pengadaan Barang canonical.
  - Jika mulai dari Flow 2-6, manifest yang sudah ada wajib diberikan melalui
    --manifest atau SPSE_PACKAGE_MANIFEST.
  - Jika mulai dari Flow 1, path manifest output harus belum ada.
`);
}

function readOptionValue(args, index, optionName) {
  const argument = args[index];
  const inlinePrefix = `${optionName}=`;
  if (argument.startsWith(inlinePrefix)) {
    return {
      value: argument.slice(inlinePrefix.length),
      consumed: 0,
    };
  }
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${optionName} membutuhkan nilai.`);
  }
  return {
    value,
    consumed: 1,
  };
}

function parseFlowNumber(value, optionName) {
  const flowNumber = Number(value);
  if (!Number.isInteger(flowNumber) || flowNumber < 1 || flowNumber > 6) {
    throw new Error(`${optionName} harus berupa angka 1 sampai 6.`);
  }
  return flowNumber;
}

function parseArguments(args) {
  const options = {
    from: 1,
    to: 6,
    headed: false,
    dryRun: false,
    preflight: false,
    resume: false,
    fromProvided: false,
    help: false,
    manifest: null,
    session: parsePrivateSession(
      process.env.SPSE_TRAINING_SESSION_ID || process.env.SPSE_FLOW_SESSION_NUMBER || 30
    ),
  };

  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--headed') {
      options.headed = true;
    } else if (argument === '--dry-run') {
      options.dryRun = true;
    } else if (argument === '--preflight') {
      options.preflight = true;
    } else if (argument === '--resume') {
      options.resume = true;
    } else if (argument === '--help' || argument === '-h') {
      options.help = true;
    } else if (argument === '--from' || argument.startsWith('--from=')) {
      const parsed = readOptionValue(args, index, '--from');
      options.from = parseFlowNumber(parsed.value, '--from');
      options.fromProvided = true;
      index += parsed.consumed;
    } else if (argument === '--to' || argument.startsWith('--to=')) {
      const parsed = readOptionValue(args, index, '--to');
      options.to = parseFlowNumber(parsed.value, '--to');
      index += parsed.consumed;
    } else if (argument === '--manifest'
      || argument.startsWith('--manifest=')) {
      const parsed = readOptionValue(args, index, '--manifest');
      options.manifest = parsed.value;
      index += parsed.consumed;
    } else if (argument === '--session'
      || argument.startsWith('--session=')) {
      const parsed = readOptionValue(args, index, '--session');
      options.session = parsePrivateSession(parsed.value);
      index += parsed.consumed;
    } else {
      throw new Error(`Opsi tidak dikenal: ${argument}`);
    }
  }

  if (options.from > options.to) {
    throw new Error('--from tidak boleh lebih besar dari --to.');
  }
  if (options.resume && options.fromProvided) {
    throw new Error('--resume tidak dapat digabungkan dengan --from.');
  }
  if (options.resume && !options.manifest) {
    throw new Error('--resume mewajibkan --manifest eksplisit.');
  }
  return options;
}

function createDefaultManifestPath() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.resolve(
    packageDir,
    `spse/runtime/packages/flow1-6-${timestamp}-${process.pid}.json`
  );
}

function resolveManifestPath(options) {
  if (options.manifest) {
    const invocationDirectory = process.env.INIT_CWD
      ? path.resolve(process.env.INIT_CWD)
      : process.cwd();
    return path.isAbsolute(options.manifest)
      ? path.normalize(options.manifest)
      : path.resolve(invocationDirectory, options.manifest);
  }
  if (options.from > 1) {
    if (!process.env.SPSE_PACKAGE_MANIFEST) {
      throw new Error(
        'SPSE_PACKAGE_MANIFEST atau --manifest wajib saat memulai dari Flow 2-6.'
      );
    }
    return path.resolve(process.env.SPSE_PACKAGE_MANIFEST);
  }
  if (process.env.SPSE_OUTPUT_PACKAGE_MANIFEST) {
    return path.resolve(process.env.SPSE_OUTPUT_PACKAGE_MANIFEST);
  }
  return createDefaultManifestPath();
}

function readManifest(manifestPath, options = {}) {
  try {
    return readPackageManifest(manifestPath, options);
  } catch (error) {
    throw new Error(
      `Manifest tidak dapat dibaca: ${manifestPath}. ${error.message}`
    );
  }
}

function validateManifestStatus(flow, manifestPath) {
  return readManifest(manifestPath, { allowedStatuses: [flow.expectedStatus], });
}

function runSpecs(specs, options, manifestPath, flowNumber, reportDir) {
  const guideFlow = (
    process.env.SPSE_GUIDE_FLOW_PATTERN || 'flow-{flow}'
  ).replace('{flow}', String(flowNumber));

  return runPlaywrightSpecs(specs, {
    headed: options.headed,
    environment: {
      ...buildSessionEnvironment(options.session),
      SPSE_PACKAGE_MANIFEST: manifestPath,
      SPSE_OUTPUT_PACKAGE_MANIFEST: manifestPath,
      SPSE_GUIDE_FLOW: guideFlow,
      SPSE_RUN_REPORT_DIR: reportDir,
    },
  });
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const manifestPath = resolveManifestPath(options);
  let startingManifest = null;
  if (options.resume) {
    startingManifest = readManifest(manifestPath);
    const resumeFlow = resolveResumeFlow(startingManifest.status);
    if (resumeFlow === null) {
      process.stdout.write(
        `Manifest sudah menyelesaikan Flow 6: ${manifestPath}\n`
      );
      return;
    }
    options.from = resumeFlow;
    if (options.from > options.to) {
      throw new Error(
        `Status manifest membutuhkan Flow ${options.from}, tetapi --to `
        + `dibatasi pada Flow ${options.to}.`
      );
    }
    process.stdout.write(
      `Resume otomatis: status ${startingManifest.status} → Flow ${options.from}\n`
    );
  }
  const selectedFlows = flows.filter((flow) => (
    flow.number >= options.from && flow.number <= options.to
  ));

  const checks = await runFlowPreflight({
    from: options.from,
    to: options.to,
    environment: {
      ...process.env,
      ...buildSessionEnvironment(options.session),
    },
    baseUrl: env.SPSE_PLATFORM?.BASE_URL,
    ppk: env.SPSE_PLATFORM?.USER?.PPK,
    session: options.session,
  });
  process.stdout.write('Preflight PASS:\n');
  checks.forEach((check) => process.stdout.write(`  - ${check}\n`));
  if (options.preflight) {
    process.stdout.write('\nPreflight selesai; tidak ada mutasi paket.\n');
    return;
  }

  if (options.from > 1) {
    startingManifest ||= readManifest(manifestPath);
    assertManifestEnvironment(startingManifest, env.SPSE_PLATFORM.BASE_URL);
    assertFlowStartStatus(options.from, startingManifest.status);
    if (!options.manifest) {
      process.stderr.write(
        'Peringatan: manifest resume berasal dari SPSE_PACKAGE_MANIFEST. '
        + 'Gunakan --manifest agar target eksplisit.\n'
      );
    }
  }
  if (options.from === 1
    && fs.existsSync(manifestPath)
    && !options.dryRun) {
    throw new Error(
      `Runner tidak akan menimpa manifest yang sudah ada: ${manifestPath}. `
      + 'Gunakan path baru atau lanjutkan dengan --from.'
    );
  }

  process.stdout.write(`Manifest: ${manifestPath}\n`);
  process.stdout.write(
    `Flow: ${options.from} sampai ${options.to}\n`
  );
  if (options.to >= 4) {
    process.stdout.write(`Sesi pelatihan: ${options.session}\n`);
  }

  let sessionLock = null;
  let runReport = null;
  let runError = null;
  try {
    if (!options.dryRun) {
      const runId = new Date().toISOString().replace(/[:.]/g, '-')
        + `-${process.pid}`;
      runReport = createFlowRunReport({
        directory: path.join(qaRunRoot, runId),
        runId,
        baseUrl: env.SPSE_PLATFORM.BASE_URL,
        manifestPath,
        initialManifest: startingManifest,
        options,
        flows: selectedFlows,
      });
      process.stdout.write(`QA report: ${runReport.directory}\n`);
    }
    if (!options.dryRun
      && usesTrainingSession(options.from, options.to)) {
      sessionLock = acquireTrainingSessionLock({
        lockDir: sessionLockDir,
        baseUrl: env.SPSE_PLATFORM.BASE_URL,
        sessionNumber: options.session,
        manifestPath,
      });
      process.stdout.write(`Lock sesi ${options.session}: aktif\n`);
    }

    for (const flow of selectedFlows) {
      process.stdout.write(`\n[Flow ${flow.number}] ${flow.name}\n`);
      const batches = flow.batches || [flow.specs];
      for (const [batchIndex, batchSpecs] of batches.entries()) {
        const batchLabel = batches.length > 1
          ? `  Batch ${batchIndex + 1}/${batches.length}: `
          : '  ';
        process.stdout.write(
          `${batchLabel}${formatPlaywrightCommand(batchSpecs, options)}\n`
        );
      }
      if (!options.dryRun) {
        const flowReport = updateFlowRunReport(
          runReport,
          flow.number,
          'RUNNING'
        );
        try {
          for (const [batchIndex, batchSpecs] of batches.entries()) {
            const batchReportDir = batches.length > 1
              ? path.join(
                flowReport.reportDir,
                `batch-${batchIndex + 1}`
              )
              : flowReport.reportDir;
            await runSpecs(
              batchSpecs,
              options,
              manifestPath,
              flow.number,
              batchReportDir
            );
          }
        } catch (error) {
          updateFlowRunReport(runReport, flow.number, 'FAILED', { error, });
          throw error;
        }
      }
      if (!options.dryRun) {
        const manifest = validateManifestStatus(flow, manifestPath);
        updateFlowRunReport(runReport, flow.number, 'PASSED');
        process.stdout.write(
          `  Status tervalidasi: ${manifest.status}\n`
        );
      }
    }

    if (options.dryRun) {
      process.stdout.write('\nDry run selesai; tidak ada test yang dijalankan.\n');
    } else {
      process.stdout.write(
        `\nFlow ${options.from}-${options.to} selesai. Manifest: ${manifestPath}\n`
      );
    }
  } catch (error) {
    runError = error;
    const runningFlow = runReport?.flows.find(
      (flow) => flow.status === 'RUNNING'
    );
    if (runningFlow) {
      updateFlowRunReport(runReport, runningFlow.number, 'FAILED', { error, });
    }
    throw error;
  } finally {
    if (runReport) {
      let finalManifest = null;
      if (fs.existsSync(manifestPath)) {
        try {
          finalManifest = readManifest(manifestPath);
        } catch (error) {
          runError ||= error;
        }
      }
      finalizeFlowRunReport(runReport, {
        status: runError ? 'FAILED' : 'PASSED',
        manifest: finalManifest,
        error: runError,
      });
      process.stdout.write(`QA summary: ${runReport.directory}/summary.md\n`);
    }
    if (sessionLock && releaseTrainingSessionLock(sessionLock)) {
      process.stdout.write(`Lock sesi ${options.session}: dilepas\n`);
    }
  }
}

main().catch((error) => {
  process.stderr.write(`\nRunner Flow 1-6 gagal: ${error.message}\n`);
  process.exitCode = 1;
});
