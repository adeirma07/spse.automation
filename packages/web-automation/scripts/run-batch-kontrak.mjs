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

export async function executeContractEndToEnd(contractIndex) {
  const profileDir = path.resolve(repoRoot, `outputs/pnbp-cirebon-spmk-kontrak-${contractIndex}`);
  const profileEnv = path.resolve(profileDir, 'profile.env');
  const manifestPath = path.resolve(profileDir, 'package.json');

  if (!fs.existsSync(profileEnv)) {
    throw new Error(`Profile env tidak ditemukan: ${profileEnv}`);
  }

  console.log('\n############################################################');
  console.log(`MEMULAI EKSEKUSI KONTRAK ${contractIndex}`);
  console.log(`Profile: ${profileEnv}`);
  console.log(`Manifest: ${manifestPath}`);
  console.log('############################################################\n');

  const envVars = { SPSE_ENV_FILE: profileEnv };

  // Helper check status manifest
  const isPostFlow6 = (m) => m && (
    m.status === 'FLOW6_SUBMISSION_COMPLETED' ||
    m.flow10SppbjNumber ||
    /^(?:FLOW[7-9]|FLOW1[0-3])/.test(m.status || '')
  );

  const isPostTahap8 = (m) => m && (
    m.flow10SppbjNumber ||
    m.status === 'FLOW10_SPPBJ_COMPLETED' ||
    /^(?:FLOW1[1-3])/.test(m.status || '')
  );

  // 1. Flow 1 - 6 (PPK Buat Paket s/d Upload Penawaran Penyedia)
  let manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
  if (!manifest || !isPostFlow6(manifest)) {
    await runStepWithRetry(
      `Kontrak ${contractIndex} - Flow 1 s/d 6`,
      () => {
        const currentManifest = fs.existsSync(manifestPath)
          ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
          : null;
        if (currentManifest && currentManifest.status && currentManifest.status !== 'FLOW6_SUBMISSION_COMPLETED') {
          return `node scripts/run-spse-flow1-6.mjs --resume --manifest "${manifestPath}" --to 6`;
        }
        return 'node scripts/run-spse-flow1-6.mjs --from 1 --to 6';
      },
      envVars
    );
  } else {
    console.log(`Flow 1-6 sudah selesai (${manifest.status}). Melanjutkan...`);
  }

  // 2. Tahap 3 - 8 (Evaluasi s/d SPPBJ)
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!isPostTahap8(manifest)) {
    await runStepWithRetry(
      `Kontrak ${contractIndex} - Tahap 3 s/d 8 (Evaluasi s/d SPPBJ)`,
      `node scripts/run-spse-nine-stages.mjs --manifest "${manifestPath}" --from-stage 3 --to-stage 8`,
      envVars
    );
  } else {
    console.log(`Tahap 3-8 sudah selesai (${manifest.status}). Melanjutkan...`);
  }

  // 3. Flow 11 Draf Kontrak
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.flow11ContractNumber) {
    await runStepWithRetry(
      `Kontrak ${contractIndex} - Flow 11 Draf Kontrak`,
      'npx playwright test spse/tests/e2e/flow11-contract.spec.js --project=spse',
      envVars
    );
  } else {
    console.log(`Flow 11 Draf Kontrak sudah selesai (${manifest.flow11ContractNumber}). Melanjutkan...`);
  }

  // 4. Flow 11 Undangan Kontrak
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const isPostInvitation = manifest.status === 'FLOW11_CONTRACT_INVITATION_SENT' ||
    Boolean(manifest.econtractSskk) ||
    Boolean(manifest.flow12SskkCompletedAt) ||
    Boolean(manifest.flow13SppCompletedAt);
  if (!isPostInvitation) {
    await runStepWithRetry(
      `Kontrak ${contractIndex} - Flow 11 Undangan Kontrak`,
      'npx playwright test spse/tests/e2e/flow11-contract-invitation.spec.js --project=spse',
      envVars
    );
  } else {
    console.log('Flow 11 Undangan Kontrak sudah selesai. Melanjutkan...');
  }

  // 5. Flow 12 SSKK & Cara Pembayaran
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.econtractSskk && !manifest.flow12SskkCompletedAt) {
    await runStepWithRetry(
      `Kontrak ${contractIndex} - Flow 12 SSKK & Cara Pembayaran`,
      'npx playwright test spse/tests/e2e/flow12-econtract-sskk.spec.js --project=spse',
      envVars
    );
  } else {
    console.log('Flow 12 SSKK sudah selesai. Melanjutkan...');
  }

  // 6. Flow 13 Penerbitan SPMK
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest.flow13SppCompletedAt) {
    await runStepWithRetry(
      `Kontrak ${contractIndex} - Flow 13 Penerbitan SPMK`,
      'npx playwright test spse/tests/e2e/flow13-econtract-spp.spec.js --project=spse',
      envVars
    );
  } else {
    console.log('Flow 13 SPMK sudah selesai. Melanjutkan...');
  }

  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  console.log('\n============================================================');
  console.log(`KONTRAK ${contractIndex} SELESAI TUNTAS SAMPAI SPMK!`);
  console.log(`Paket ID: ${manifest.packageId}`);
  console.log(`SPPBJ: ${manifest.flow10SppbjNumber}`);
  console.log(`Kontrak: ${manifest.flow11ContractNumber}`);
  console.log(`SPMK: ${manifest.flow13SppEvidence?.data?.sppNumber}`);
  console.log('============================================================\n');
}

// CLI invocation
const targetIndex = process.argv[2] ? parseInt(process.argv[2], 10) : null;
if (targetIndex) {
  executeContractEndToEnd(targetIndex).catch(err => {
    console.error(`FATAL ERROR Kontrak ${targetIndex}:`, err);
    process.exit(1);
  });
}

