/* eslint-disable no-console */
import {
  select,
  input,
  confirm,
} from '@inquirer/prompts';
import chalk from 'chalk';
import {
  SPSE_PACKAGE_TYPES,
  SPSE_METHODS_BY_TYPE,
  SPSE_STAGES_BY_METHOD,
  findMethodMeta,
  normalizeOverrides,
  buildExecutionPlan,
  formatStepCommand,
} from '../data/spse-flows.js';
import { getRepoRoot } from '../utils/executor.js';
import { listEnvFiles } from '../utils/spse-runner.js';

export async function runBuatPaketWizard() {
  const repoRoot = getRepoRoot();
  console.log(chalk.cyan.bold('\n=== SPSE Buat Paket (Interactive CLI) ===\n'));

  const packageType = await select({
    message: 'Paket apa yang diinginkan?',
    choices: SPSE_PACKAGE_TYPES.map((item) => ({
      name: item.name,
      value: item.value,
      description: item.description,
    })),
  });

  const method = await select({
    message: 'Metode apa yang diinginkan?',
    choices: SPSE_METHODS_BY_TYPE[packageType],
  });
  const methodMeta = findMethodMeta(method);

  const stageList = SPSE_STAGES_BY_METHOD[method];
  const stageValue = await select({
    message: 'Paketnya ingin dijalankan sampai tahap mana?',
    choices: stageList.map((stage) => ({
      name: stage.name,
      value: stage.value,
    })),
    pageSize: 15,
  });
  const stage = stageList.find((item) => item.value === stageValue);

  const configMode = await select({
    message: 'Gunakan konfigurasi Default atau Custom?',
    choices: [
      {
        name: 'Default (as-is sesuai .env / fixture automation)',
        value: 'default',
      },
      {
        name: 'Custom (ganti Penyedia, HPS, RUP ID, env file, sesi, manifest, dll.)',
        value: 'custom',
      },
    ],
  });

  let providerName = '';
  let hpsValue = '';
  let rupId = '';
  let packageName = '';
  let envFile = '';
  let sessionId = '';
  let manifestPath = '';
  let fromStage = '';
  let econtractCombined = false;
  let uiMode = process.env.SPSE_UI_MODE || 'new';
  let headed = false;
  let preflight = false;

  if (configMode === 'custom') {
    const envFiles = listEnvFiles(repoRoot);
    if (envFiles.length > 0) {
      envFile = await select({
        message: 'Pilih file environment:',
        choices: [
          {
            name: 'Default (.env aktif)',
            value: '',
          },
          ...envFiles.map((file) => ({
            name: file,
            value: file,
          })),
        ],
      });
    }

    providerName = (await input({
      message: 'Nama Penyedia (kosongkan untuk pakai default):',
      default: '',
    })).trim();

    hpsValue = (await input({
      message: 'Jumlah HPS dalam angka tanpa titik/koma (kosongkan untuk default):',
      default: '',
      validate: (val) => {
        if (!val.trim()) return true;
        return /^\d+$/.test(val.trim()) || 'Masukkan angka saja (contoh: 300000000)';
      },
    })).trim();

    rupId = (await input({
      message: 'RUP ID (kosongkan untuk default):',
      default: '',
    })).trim();

    packageName = (await input({
      message: 'Nama Paket custom (opsional, kosongkan untuk default):',
      default: '',
    })).trim();

    manifestPath = (await input({
      message: 'Path manifest (opsional, isi hanya untuk resume/paket yang sudah ada):',
      default: '',
    })).trim();

    if (manifestPath && stage.runner !== 'tender-resume') {
      const targetIndex = stageList.findIndex((item) => item.value === stage.value);
      const startCandidates = stageList
        .slice(0, targetIndex + 1)
        .filter((item) => item.runner !== 'tender-resume');
      if (startCandidates.length > 1) {
        fromStage = await select({
          message: 'Mulai eksekusi dari tahap mana?',
          choices: [
            {
              name: 'Otomatis / Dari tahap awal',
              value: '',
            },
            ...startCandidates.map((item) => ({
              name: item.name,
              value: item.value,
            })),
          ],
          pageSize: 12,
        });
      }
    }

    if (methodMeta?.supportsSession) {
      sessionId = (await input({
        message: 'ID Sesi pelatihan (30–39, kosongkan untuk default):',
        default: '',
      })).trim();
    }

    if (methodMeta?.supportsCombinedEcontract && stage.toStage === 9) {
      econtractCombined = await confirm({
        message: 'Gunakan mode e-Kontrak gabungan (SPSE_ECONTRACT_COMBINED=true)?',
        default: false,
      });
    }

    uiMode = await select({
      message: 'Pilih mode UI SPSE:',
      choices: [
        {
          name: 'new (tombol Masuk / UI baru)',
          value: 'new',
        },
        {
          name: 'legacy (tombol LOGIN / UI lama)',
          value: 'legacy',
        },
      ],
      default: uiMode,
    });
  }

  headed = await confirm({
    message: 'Tampilkan browser saat berjalan (--headed)?',
    default: false,
  });

  if (stage.runner === 'flow1-6' || stage.runner === 'stages1-9' || stage.runner === 'tender') {
    preflight = await confirm({
      message: 'Jalankan preflight check saja (tanpa membuat mutasi)?',
      default: false,
    });
  }

  const overrides = normalizeOverrides({
    packageType,
    method,
    providerName,
    hpsValue,
    rupId,
    packageName,
    envFile,
    sessionId,
    manifestPath,
    econtractCombined,
  });

  const plan = buildExecutionPlan({
    packageType,
    method,
    stage,
    fromStage,
    uiMode,
    headed,
    preflight,
    overrides,
    manifestPath,
    sessionId,
    repoRoot,
  });

  console.log(chalk.yellow.bold('\n--- Ringkasan Eksekusi ---'));
  console.log(`Jenis Paket   : ${packageType}`);
  console.log(`Metode        : ${method}`);
  console.log(`Target Tahap  : ${stage.name}`);
  console.log(`Konfigurasi   : ${configMode}`);
  console.log(`UI Mode       : ${uiMode}`);
  console.log(`Headed        : ${headed ? 'Ya' : 'Tidak'}`);
  console.log(`Preflight     : ${preflight ? 'Ya' : 'Tidak'}`);
  if (plan.manifestPath) {
    console.log(`Manifest      : ${plan.manifestPath}`);
  }
  if (Object.keys(overrides).length > 0) {
    console.log('ENV Overrides :');
    for (const [key, value] of Object.entries(overrides)) {
      console.log(`  - ${key}=${value}`);
    }
  }
  console.log(chalk.cyan(`\nLangkah yang akan dijalankan (${plan.steps.length} langkah):`));
  plan.steps.forEach((step, index) => {
    console.log(`  ${index + 1}. ${step.label}`);
    console.log(chalk.gray(`     $ ${formatStepCommand(step)}`));
  });

  if (plan.warnings.length > 0) {
    console.log(chalk.yellow.bold('\nCatatan:'));
    for (const note of plan.warnings) {
      console.log(chalk.yellow(`  - ${note}`));
    }
  }
  console.log('');

  const proceed = await confirm({
    message: 'Jalankan sekarang?',
    default: true,
  });

  return {
    proceed,
    plan,
    repoRoot,
  };
}
