import { assertManifestEnvironment } from '../spse/utils/manifest-environment.js';
import { isNamedTrainingSession } from '../spse/utils/training-session-id.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatPlaywrightCommand, runPlaywrightSpecs } from './lib/playwright-runner.mjs';
import { env } from '../../common-module/config/index.js';
import { readPackageManifest } from '../spse/utils/package-manifest.js';
import {
  assertResumeEvidenceGates,
  assertStatusAtOrBeyond,
} from '../spse/utils/nine-stage-runner-gates.js';
import { assertNineStageEvidence } from '../spse/utils/nine-stage-evidence.js';
import { parsePrivateSession } from '../spse/utils/flow1-6-preflight.js';
import { runFlow7Preflight } from '../spse/utils/flow7-preflight.js';
import {
  acquireTrainingSessionLock,
  releaseTrainingSessionLock,
} from '../spse/utils/training-session-lock.js';

const packageDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const repositoryRoot = path.resolve(packageDirectory, '../..');
const sessionLockDir = path.resolve(
  packageDirectory,
  'spse/runtime/session-locks'
);

const stages = [
  {
    number: 1,
    name: 'Pemberian Penjelasan',
    expectedStatus: 'FLOW5_EXPLANATION_COMPLETED',
    specs: ['spse/tests/e2e/flow5-explanation.spec.js'],
  },
  {
    number: 2,
    name: 'Upload Dokumen Penawaran',
    expectedStatus: 'FLOW6_SUBMISSION_COMPLETED',
    specs: [
      'spse/tests/e2e/flow6-qualification.spec.js',
      'spse/tests/e2e/flow6-offer.spec.js',
    ],
  },
  {
    number: 3,
    name: 'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
    expectedStatus: 'FLOW6_SUBMISSION_COMPLETED',
    evidenceField: 'flow7EvaluationValidatedAt',
    specs: ['spse/tests/e2e/flow7-evaluation-schedule.spec.js'],
  },
  {
    number: 4,
    name: 'Pembuktian Kualifikasi',
    expectedStatus: 'FLOW7_QUALIFICATION_PROVEN',
    specs: ['spse/tests/e2e/flow7-proof-qualification.spec.js'],
  },
  {
    number: 5,
    name: 'Klarifikasi dan Negosiasi Teknis dan Harga',
    expectedStatus: 'FLOW8_NEGOTIATION_COMPLETED',
    specs: ['spse/tests/e2e/flow8-negotiation.spec.js'],
  },
  {
    number: 6,
    name: 'Penetapan Pemenang',
    expectedStatus: 'FLOW9_WINNER_SET',
    specs: ['spse/tests/e2e/flow9-set-winner.spec.js'],
  },
  {
    number: 7,
    name: 'Pengumuman Pemenang',
    expectedStatus: 'FLOW9_WINNER_SET',
    evidenceField: 'flow10WinnerAnnouncementValidatedAt',
    specs: [
      'spse/tests/e2e/flow10-winner-announcement-schedule.spec.js',
    ],
  },
  {
    number: 8,
    name: 'Surat Penunjukan Penyedia Barang/Jasa',
    expectedStatus: 'FLOW10_SPPBJ_COMPLETED',
    specs: ['spse/tests/e2e/flow10-sppbj.spec.js'],
  },
  {
    number: 9,
    name: 'Penandatanganan Kontrak',
    expectedStatus: 'FLOW11_CONTRACT_SIGNED',
    specs: process.env.SPSE_ECONTRACT_COMBINED === 'true' ? [
      'spse/tests/e2e/flow11-14-econtract-combined.spec.js',
    ] : [
      'spse/tests/e2e/flow11-contract.spec.js',
      'spse/tests/e2e/flow11-contract-invitation.spec.js',
      'spse/tests/e2e/flow11-contract-signing.spec.js',
    ],
  },
];

function printHelp() {
  process.stdout.write(`
Menjalankan sembilan tahap jadwal Penunjukan Langsung secara berurutan.

Usage:
  npm run test:spse:stages1-9 -- --manifest <path> [options]
  npm run test:stages1-9 -- --manifest <path> [options]

Options:
  --manifest <path>    Manifest paket yang sudah diterima Penyedia
  --from-stage <1-9>   Mulai dari tahap tertentu (default: 1)
  --to-stage <1-9>     Berhenti pada tahap tertentu (default: 9)
  --session <id|30-39>    Sesi privat Flow 7–11 (default: 30)
  --preflight          Validasi Flow 7 tanpa browser atau mutasi
  --headed             Tampilkan browser
  --dry-run            Tampilkan urutan tanpa menjalankan browser
  --verify-only        Audit evidence manifest tanpa browser atau mutasi
  --help, -h           Tampilkan bantuan

Setiap tahap membaca tanggal dari /spse/nontender/{id}/jadwal dan mengubah
Sesi Pelatihan ke titik tengah rentang tersebut. Variable *_TIME hanya menjadi
override diagnostik opsional.
`);
}

function readOptionValue(argumentsList, index, optionName) {
  const argument = argumentsList[index];
  if (argument.startsWith(`${optionName}=`)) {
    return {
      value: argument.slice(optionName.length + 1),
      consumed: 0,
    };
  }
  const value = argumentsList[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${optionName} membutuhkan nilai.`);
  }
  return {
    value,
    consumed: 1,
  };
}

function parseStageNumber(value, optionName) {
  const stageNumber = Number(value);
  if (!Number.isInteger(stageNumber)
    || stageNumber < 1
    || stageNumber > 9) {
    throw new Error(`${optionName} harus berupa angka 1 sampai 9.`);
  }
  return stageNumber;
}

function parseArguments(argumentsList) {
  const options = {
    fromStage: 1,
    toStage: 9,
    manifest: process.env.SPSE_PACKAGE_MANIFEST || null,
    headed: false,
    dryRun: false,
    verifyOnly: false,
    preflight: false,
    help: false,
    session: parsePrivateSession(
      process.env.SPSE_TRAINING_SESSION_ID || process.env.SPSE_FLOW7_SESSION_NUMBER || 30
    ),
  };

  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === '--headed') {
      options.headed = true;
    } else if (argument === '--dry-run') {
      options.dryRun = true;
    } else if (argument === '--verify-only') {
      options.verifyOnly = true;
    } else if (argument === '--preflight') {
      options.preflight = true;
    } else if (argument === '--help' || argument === '-h') {
      options.help = true;
    } else if (argument === '--manifest'
      || argument.startsWith('--manifest=')) {
      const parsed = readOptionValue(argumentsList, index, '--manifest');
      options.manifest = parsed.value;
      index += parsed.consumed;
    } else if (argument === '--from-stage'
      || argument.startsWith('--from-stage=')) {
      const parsed = readOptionValue(argumentsList, index, '--from-stage');
      options.fromStage = parseStageNumber(
        parsed.value,
        '--from-stage'
      );
      index += parsed.consumed;
    } else if (argument === '--to-stage'
      || argument.startsWith('--to-stage=')) {
      const parsed = readOptionValue(argumentsList, index, '--to-stage');
      options.toStage = parseStageNumber(parsed.value, '--to-stage');
      index += parsed.consumed;
    } else if (argument === '--session'
      || argument.startsWith('--session=')) {
      const parsed = readOptionValue(argumentsList, index, '--session');
      options.session = parsePrivateSession(parsed.value);
      index += parsed.consumed;
    } else {
      throw new Error(`Opsi tidak dikenal: ${argument}`);
    }
  }

  if (options.fromStage > options.toStage) {
    throw new Error('--from-stage tidak boleh lebih besar dari --to-stage.');
  }
  if (options.dryRun && options.verifyOnly) {
    throw new Error('--dry-run dan --verify-only tidak dapat digunakan bersama.');
  }
  if (options.preflight && (options.dryRun || options.verifyOnly)) {
    throw new Error(
      '--preflight tidak dapat digabungkan dengan --dry-run/--verify-only.'
    );
  }
  if (!options.manifest && !options.help && !options.dryRun) {
    throw new Error(
      '--manifest atau SPSE_PACKAGE_MANIFEST wajib tersedia.'
    );
  }
  return options;
}

function runSpec(spec, options, manifestPath, stageNumber) {
  const configuredReportDir = process.env.SPSE_RUN_REPORT_DIR?.trim();
  const reportDir = configuredReportDir
    ? path.isAbsolute(configuredReportDir)
      ? configuredReportDir
      : path.resolve(repositoryRoot, configuredReportDir)
    : undefined;
  const specReportDir = reportDir
    ? path.join(
      reportDir,
      `stage-${stageNumber}`,
      path.basename(spec, path.extname(spec))
    )
    : undefined;

  return runPlaywrightSpecs([spec], {
    headed: options.headed,
    environment: {
      SPSE_PACKAGE_MANIFEST: manifestPath,
      SPSE_GUIDE_FLOW: `stage-${stageNumber}`,
      SPSE_TRAINING_SESSION_ID: isNamedTrainingSession(options.session) ? options.session : '',
      SPSE_FLOW7_SESSION_NUMBER: String(options.session),
      SPSE_FLOW8_SESSION: String(options.session),
      SPSE_FLOW9_SESSION: String(options.session),
      SPSE_FLOW10_SESSION: String(options.session),
      SPSE_FLOW11_SESSION: String(options.session),
      SPSE_FLOW12_SESSION: String(options.session),
      SPSE_FLOW13_SESSION: String(options.session),
      SPSE_FLOW14_SESSION: String(options.session),
      ...(specReportDir
        ? { SPSE_RUN_REPORT_DIR: specReportDir, }
        : {}),
    },
  });
}

function validateStage(stage, manifestPath) {
  const manifest = readPackageManifest(manifestPath, { requiredFields: ['procurementPackageId'], });
  assertStatusAtOrBeyond(
    manifest.status,
    stage.expectedStatus,
    `Tahap ${stage.number} ${stage.name}`
  );
  if (stage.evidenceField && !manifest[stage.evidenceField]) {
    throw new Error(
      `Tahap ${stage.number} belum memiliki evidence `
      + `${stage.evidenceField} pada manifest.`
    );
  }
  return manifest;
}

function resolveManifestPath(manifestPath) {
  const workingDirectoryPath = path.resolve(manifestPath);
  const repositoryPath = path.resolve(repositoryRoot, manifestPath);
  if (fs.existsSync(workingDirectoryPath)) {
    return workingDirectoryPath;
  }
  if (fs.existsSync(repositoryPath)) {
    return repositoryPath;
  }
  return workingDirectoryPath;
}

function displayManifestPath(manifestPath) {
  return manifestPath.replace(
    /\b[0-9A-HJKMNP-TV-Z]{26}\b/g,
    '<REDACTED_ULID>'
  );
}

function executeFlow7Preflight({
  manifestPath,
  sessionNumber,
  fromStage,
}) {
  const result = runFlow7Preflight({
    manifestPath,
    sessionNumber,
    fromStage,
    environment: process.env,
    baseUrl: env.SPSE_PLATFORM?.BASE_URL,
  });
  process.stdout.write('Preflight Flow 7: LULUS\n');
  process.stdout.write(`Manifest: ${displayManifestPath(manifestPath)}\n`);
  process.stdout.write('Paket: <REDACTED_ULID>\n');
  process.stdout.write(`Provider: ${result.provider}\n`);
  process.stdout.write(`Sesi pelatihan: ${result.sessionNumber}\n`);
  process.stdout.write(
    `Status/revision: ${result.status} / ${result.revision}\n`
  );
  return result;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  const manifestPath = options.manifest
    ? resolveManifestPath(options.manifest)
    : path.resolve(packageDirectory, 'dry-run-manifest.json');
  const selectedStages = stages.filter(({ number }) => (
    number >= options.fromStage && number <= options.toStage
  ));
  const usesFlow7Session = selectedStages.some(
    ({ number }) => number === 3 || number === 4
  );
  const usesPrivateSession = selectedStages.some(
    ({ number }) => number >= 3 && number <= 9
  );

  if (options.preflight) {
    if (!usesFlow7Session) {
      throw new Error(
        'Preflight Flow 7 membutuhkan rentang yang mencakup Tahap 3 atau 4.'
      );
    }
    executeFlow7Preflight({
      manifestPath,
      sessionNumber: options.session,
      fromStage: options.fromStage,
    });
    return;
  }

  if (options.verifyOnly) {
    const manifest = readPackageManifest(
      manifestPath,
      { requiredFields: ['procurementPackageId'], }
    );
    const results = assertNineStageEvidence(manifest, {
      fromStage: options.fromStage,
      toStage: options.toStage,
    });
    process.stdout.write(`Manifest: ${displayManifestPath(manifestPath)}\n`);
    process.stdout.write(
      `Verifikasi aman Tahap ${options.fromStage} sampai ${options.toStage} `
      + '(tanpa browser/mutasi)\n'
    );
    for (const result of results) {
      process.stdout.write(
        `[LULUS] Tahap ${result.number} ${result.name}: ${result.summary}\n`
      );
    }
    process.stdout.write('\nSeluruh evidence tahap terpilih tervalidasi.\n');
    return;
  }

  if (!options.dryRun) {
    const initialManifest = readPackageManifest(
      manifestPath,
      { requiredFields: ['procurementPackageId'], }
    );
    assertManifestEnvironment(initialManifest, env.SPSE_PLATFORM.BASE_URL);
    assertResumeEvidenceGates(initialManifest, options.fromStage);
  }
  process.stdout.write(`Manifest: ${displayManifestPath(manifestPath)}\n`);
  process.stdout.write(
    `Tahap: ${options.fromStage} sampai ${options.toStage}\n`
  );
  if (usesPrivateSession) {
    process.stdout.write(`Sesi privat tahapan lanjutan: #${options.session}\n`);
  }

  let sessionLock = null;
  try {
    if (!options.dryRun && usesPrivateSession) {
      sessionLock = acquireTrainingSessionLock({
        lockDir: sessionLockDir,
        baseUrl: env.SPSE_PLATFORM.BASE_URL,
        sessionNumber: options.session,
        manifestPath,
      });
      process.stdout.write(`Lock sesi ${options.session}: aktif\n`);
    }
    for (const stage of selectedStages) {
      process.stdout.write(`\n[Tahap ${stage.number}] ${stage.name}\n`);
      if (!options.dryRun && [3, 4].includes(stage.number)) {
        executeFlow7Preflight({
          manifestPath,
          sessionNumber: options.session,
          fromStage: stage.number,
        });
      }
      for (const spec of stage.specs) {
        process.stdout.write(`  ${formatPlaywrightCommand([spec], options)}\n`);
        if (!options.dryRun) {
          await runSpec(spec, options, manifestPath, stage.number);
        }
      }
      if (!options.dryRun) {
        const manifest = validateStage(stage, manifestPath);
        process.stdout.write(
          `  Status tervalidasi: ${manifest.status}\n`
        );
      }
    }
  } finally {
    if (sessionLock && releaseTrainingSessionLock(sessionLock)) {
      process.stdout.write(`Lock sesi ${options.session}: dilepas\n`);
    }
  }

  process.stdout.write(options.dryRun
    ? '\nDry run selesai; browser tidak dijalankan.\n'
    : '\nSembilan tahap selesai. Manifest: '
      + `${displayManifestPath(manifestPath)}\n`);
}

main().catch((error) => {
  process.stderr.write(`\nRunner sembilan tahap gagal: ${error.message}\n`);
  process.exitCode = 1;
});
