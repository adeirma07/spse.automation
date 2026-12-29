/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webAutomationDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webAutomationDir, '../..');

function runCommand(cmd, env = {}, cwd = webAutomationDir) {
  console.log(`\n>>> EXEC: ${cmd}`);
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, {
      shell: true,
      cwd,
      env: {
        ...process.env,
        ...env
      },
      stdio: 'inherit',
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Command failed with code ${code}: ${cmd}`));
      }
    });
  });
}

async function runStepWithRetry(name, cmd, env, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log('\n========================================');
      console.log(`[Attempt ${attempt}/${maxRetries}] ${name}`);
      console.log('========================================');
      const commandToRun = typeof cmd === 'function' ? cmd() : cmd;
      await runCommand(commandToRun, env);
      console.log(`\n[SUCCESS] ${name}`);
      return;
    } catch (err) {
      console.error(`\n[FAILED attempt ${attempt}] ${name}: ${err.message}`);
      if (attempt === maxRetries) {
        throw err;
      }
      console.log('Menunggu 5 detik sebelum retry...');
      await new Promise(r => setTimeout(r, 5000));
    }
  }
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function parseProfileEnv(filePath) {
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export async function executePackageEndToEnd(packageIndex) {
  const profileDir = path.resolve(repoRoot, `outputs/batch9-ekontrak-20261113/paket-${packageIndex}`);
  const profileEnv = path.resolve(profileDir, 'profile.env');
  const manifestPath = path.resolve(profileDir, 'package.json');

  if (!fs.existsSync(profileEnv)) {
    throw new Error(`Profile env tidak ditemukan: ${profileEnv}`);
  }

  const profile = parseProfileEnv(profileEnv);
  const isPpRoute = profile.SPSE_OAP_PP_E2E === 'true' || profile.SPSE_ASSIGN_TO_PP === 'true';
  const isPengadaanLangsung = profile.SPSE_METODE_PEMILIHAN === 'Pengadaan Langsung';

  console.log('\n############################################################');
  console.log(`MEMULAI EKSEKUSI PAKET ${packageIndex} (${profile.SPSE_METODE_PEMILIHAN} / ${isPpRoute ? 'PP' : 'UKPBJ-Pokja'})`);
  console.log(`Nama: ${profile.SPSE_PACKAGE_NAME}`);
  console.log(`Profile: ${profileEnv}`);
  console.log(`Manifest: ${manifestPath}`);
  console.log('############################################################\n');

  const envVars = { SPSE_ENV_FILE: profileEnv };

  const isPostFlow6 = m => m && (
    m.status === 'FLOW6_SUBMISSION_COMPLETED'
    || Boolean(m.flow10SppbjNumber)
    || /^(?:FLOW[7-9]|FLOW1[0-3])/.test(m.status || '')
  );
  const isPostEvaluation = m => m && (
    m.status === 'FLOW8_NEGOTIATION_COMPLETED'
    || m.status === 'FLOW9_WINNER_SET'
    || Boolean(m.flow10SppbjNumber)
    || /^(?:FLOW9|FLOW1[0-3])/.test(m.status || '')
  );
  const isPostWinner = m => m && (
    m.status === 'FLOW9_WINNER_SET'
    || Boolean(m.flow10SppbjNumber)
    || /^FLOW1[0-3]/.test(m.status || '')
  );
  const isPostTahap8 = m => m && (
    Boolean(m.flow10SppbjNumber)
    || m.status === 'FLOW10_SPPBJ_COMPLETED'
    || /^FLOW1[1-3]/.test(m.status || '')
  );

  // A. Flow 1 - 6
  let manifest = readJsonIfExists(manifestPath);
  if (!manifest || !isPostFlow6(manifest)) {
    if (!isPpRoute) {
      await runStepWithRetry(
        `Paket ${packageIndex} - Flow 1 s/d 6 (UKPBJ-Pokja)`,
        () => {
          const cur = readJsonIfExists(manifestPath);
          if (cur && cur.status && cur.status !== 'FLOW6_SUBMISSION_COMPLETED') {
            return `node scripts/run-spse-flow1-6.mjs --resume --manifest "${manifestPath}" --to 6`;
          }
          return 'node scripts/run-spse-flow1-6.mjs --from 1 --to 6';
        },
        envVars
      );
    } else {
      // Flow 1: PPK buat paket & kirim ke PP
      manifest = readJsonIfExists(manifestPath);
      if (!manifest) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Flow 1 (PPK buat paket & kirim ke PP)`,
          'npx playwright test spse/tests/e2e/create-health-construction-non-tender.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }

      // Flow 2/3: Persiapan & persetujuan PP
      manifest = readJsonIfExists(manifestPath);
      if (!manifest.ppPreparationCompletedAt) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Flow 2/3 (Persiapan & Persetujuan PP)`,
          'npx playwright test spse/tests/e2e/oap-pp-prepare.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }

      // Flow 4: Penyedia menerima paket
      manifest = readJsonIfExists(manifestPath);
      if (manifest.status === 'PP_APPROVED') {
        await runStepWithRetry(
          `Paket ${packageIndex} - Flow 4 (Penyedia terima paket)`,
          'npx playwright test spse/tests/e2e/accept-non-tender-provider.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }

      // Flow 5: Pemberian Penjelasan (hanya Penunjukan Langsung; Pengadaan Langsung 5 tahap tidak ada Flow 5)
      manifest = readJsonIfExists(manifestPath);
      if (!isPengadaanLangsung && manifest.status === 'ACCEPTED_BY_PROVIDER') {
        await runStepWithRetry(
          `Paket ${packageIndex} - Flow 5 (Pemberian Penjelasan)`,
          'npx playwright test spse/tests/e2e/flow5-explanation.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }

      // Flow 6a: Kualifikasi
      manifest = readJsonIfExists(manifestPath);
      if (['ACCEPTED_BY_PROVIDER', 'FLOW5_EXPLANATION_COMPLETED'].includes(manifest.status)) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Flow 6 Kualifikasi`,
          'npx playwright test spse/tests/e2e/flow6-qualification.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }

      // Flow 6b: Penawaran
      manifest = readJsonIfExists(manifestPath);
      if (!isPostFlow6(manifest)) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Flow 6 Penawaran`,
          'npx playwright test spse/tests/e2e/flow6-offer.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }
    }
  } else {
    console.log(`Flow 1-6 sudah selesai (${manifest.status}). Melanjutkan...`);
  }

  // B. Tahap 3 - 8 (Evaluasi s/d SPPBJ)
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!isPostTahap8(manifest)) {
    if (!isPpRoute) {
      await runStepWithRetry(
        `Paket ${packageIndex} - Tahap 3 s/d 8 (Evaluasi s/d SPPBJ UKPBJ-Pokja)`,
        () => {
          const cur = readJsonIfExists(manifestPath);
          let fromStage = 3;
          if (cur?.status === 'FLOW10_ANNOUNCEMENT_COMPLETED') {
            fromStage = 8;
          } else if (isPostWinner(cur)) {
            fromStage = 7;
          } else if (isPostEvaluation(cur)) {
            fromStage = 6;
          } else if (cur?.status === 'FLOW7_QUALIFICATION_PROVEN') {
            fromStage = 5;
          } else if (cur?.status === 'FLOW7_EVALUATION_COMPLETED') {
            fromStage = 4;
          }
          return `node scripts/run-spse-nine-stages.mjs --manifest "${manifestPath}" --from-stage ${fromStage} --to-stage 8`;
        },
        envVars
      );
    } else {
      if (!isPostEvaluation(manifest)) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Tahap 3 s/d 5 (Evaluasi, Pembuktian, Negosiasi PP)`,
          `node scripts/run-spse-nine-stages.mjs --manifest "${manifestPath}" --from-stage 3 --to-stage 5`,
          envVars
        );
      }
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (!isPostWinner(manifest)) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Tahap 6 (Penetapan Pemenang PP)`,
          'npx playwright test spse/tests/e2e/oap-pp-set-winner.spec.js --project=spse --workers=1 --retries=0',
          envVars
        );
      }
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (!isPostTahap8(manifest)) {
        await runStepWithRetry(
          `Paket ${packageIndex} - Tahap 7 s/d 8 (Pengumuman & SPPBJ)`,
          `node scripts/run-spse-nine-stages.mjs --manifest "${manifestPath}" --from-stage 7 --to-stage 8`,
          envVars
        );
      }
    }
  } else {
    console.log(`Tahap 3-8 sudah selesai (${manifest.status}). Melanjutkan...`);
  }

  // C. Flow 11 Draf Kontrak
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.flow11ContractNumber) {
    await runStepWithRetry(
      `Paket ${packageIndex} - Flow 11 Draf Kontrak/SPK`,
      'npx playwright test spse/tests/e2e/flow11-contract.spec.js --project=spse --workers=1 --retries=0',
      envVars
    );
  } else {
    console.log(`Flow 11 Draf Kontrak sudah selesai (${manifest.flow11ContractNumber}). Melanjutkan...`);
  }

  // D. Flow 11 Undangan Kontrak
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const isPostInvitation = manifest.status === 'FLOW11_CONTRACT_INVITATION_SENT'
    || Boolean(manifest.econtractSskk)
    || Boolean(manifest.flow12SskkCompletedAt)
    || Boolean(manifest.flow13SppCompletedAt);
  if (!isPostInvitation) {
    await runStepWithRetry(
      `Paket ${packageIndex} - Flow 11 Undangan Kontrak`,
      'npx playwright test spse/tests/e2e/flow11-contract-invitation.spec.js --project=spse --workers=1 --retries=0',
      envVars
    );
  } else {
    console.log('Flow 11 Undangan Kontrak sudah selesai. Melanjutkan...');
  }

  // E. Flow 12 SSKK & Cara Pembayaran
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.econtractSskk && !manifest.flow12SskkCompletedAt) {
    await runStepWithRetry(
      `Paket ${packageIndex} - Flow 12 SSKK & Cara Pembayaran`,
      'npx playwright test spse/tests/e2e/flow12-econtract-sskk.spec.js --project=spse --workers=1 --retries=0',
      envVars
    );
  } else {
    console.log('Flow 12 SSKK sudah selesai. Melanjutkan...');
  }

  // F. Flow 13 Penerbitan SPMK / SPP
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.flow13SppCompletedAt) {
    await runStepWithRetry(
      `Paket ${packageIndex} - Flow 13 Penerbitan SPMK/SPP`,
      'npx playwright test spse/tests/e2e/flow13-econtract-spp.spec.js --project=spse --workers=1 --retries=0',
      envVars
    );
  } else {
    console.log('Flow 13 SPMK/SPP sudah selesai. Melanjutkan...');
  }

  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (process.env.SPSE_EMAIL_VALIDATION === 'true' && !manifest.postalEmailValidation?.allMatched) {
    await runStepWithRetry(
      `Paket ${packageIndex} - Validasi Email Postal`,
      'npx playwright test spse/tests/e2e/postal-email-validation.spec.js --project=spse --workers=1 --retries=0',
      envVars
    );
  }

  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  console.log('\n============================================================');
  console.log(`PAKET ${packageIndex} SELESAI TUNTAS SAMPAI EKONTRAK!`);
  console.log(`Paket ID: ${manifest.packageId}`);
  console.log(`Nama: ${manifest.packageName}`);
  console.log(`SPPBJ: ${manifest.flow10SppbjNumber}`);
  console.log(`Kontrak: ${manifest.flow11ContractNumber}`);
  console.log(`SPMK/SPP: ${manifest.flow13SppEvidence?.data?.sppNumber}`);
  console.log('============================================================\n');
}

async function main() {
  const args = process.argv.slice(2);
  let indices = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  if (args.length === 1 && args[0].includes('-')) {
    const [start, end] = args[0].split('-').map(Number);
    indices = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  } else if (args.length > 0) {
    indices = args.map(Number);
  }
  for (const idx of indices) {
    await executePackageEndToEnd(idx);
  }
}

main().catch((err) => {
  console.error('FATAL ERROR Batch 9:', err);
  process.exit(1);
});

