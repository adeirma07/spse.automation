/* eslint-disable no-console */
/**
 * Membuat paket SPSE Automation Starter ringan & bersih untuk dibagikan ke tim.
 *
 * Contoh:
 *   npm run export:starter
 *   node packages/qa-cli/scripts/export-starter.mjs --out outputs/starter-release
 *   node packages/qa-cli/scripts/export-starter.mjs --no-zip
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../../..');

function readArgValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  if (index >= 0 && process.argv[index + 1]) {
    return process.argv[index + 1];
  }
  return fallback;
}

const outRoot = path.resolve(repoRoot, readArgValue('--out', 'outputs/starter-release'));
const includeVisualGuide = process.argv.includes('--include-visual-guide');
const createZip = !process.argv.includes('--no-zip');
const bundleName = readArgValue('--name', 'spse-automation-starter');
const bundleDir = path.join(outRoot, bundleName);
const zipPath = path.join(outRoot, `${bundleName}.zip`);

const EXCLUDED_NAMES = new Set([
  '.git',
  'node_modules',
  '.env',
  '.env.preproduction',
  '.env.oap-dki',
  '.DS_Store',
  '.local',
  '.auth',
  '.codex',
  '.claude',
  '.counter.json',
  '.tender-counter.json',
  '.qa-last-run.json',
  'playwright-report',
  'test-results',
  'outputs',
  'output',
  'tmp',
  'graphify-out',
  'actor-profiles.json',
]);

const FORBIDDEN_SECRET_PATTERNS = [
  /(^|\/)\.env$/,
  /(^|\/)\.env\.preproduction$/,
  /(^|\/)\.env\.oap-dki$/,
  /(^|\/)\.local(\/|$)/,
  /(^|\/)\.auth(\/|$)/,
  /(^|\/)actor-profiles\.json$/,
];

const ROOT_INCLUDE = [
  '.env.example',
  '.env.preproduction.example',
  '.gitignore',
  '.npmrc',
  '.testcaseignore',
  'CONTRIBUTING.md',
  'README.md',
  'alias-loader.mjs',
  'eslint-base.config.js',
  'eslint-plugin-test-tagging-rules.js',
  'eslint.config.js',
  'jsconfig.json',
  'lint-staged.config.js',
  'package-lock.json',
  'package.json',
  '.github',
  '.vscode',
  'docs',
  'packages',
];

function shouldExclude(relativePath) {
  const normalized = relativePath.split(path.sep).join('/');
  const parts = normalized.split('/');
  const baseName = parts[parts.length - 1];

  if (EXCLUDED_NAMES.has(baseName)) return true;
  if (normalized.includes('/spse/runtime/')) return true;
  if (normalized === 'packages/web-automation/spse/runtime') return true;
  if (normalized.startsWith('packages/web-automation/docs/visual-guide-') && !includeVisualGuide) {
    return true;
  }
  if (/^\.env\..+$/.test(baseName) && !baseName.endsWith('.example')) {
    return true;
  }
  return false;
}

function copyFiltered(srcPath, destPath, relPath) {
  if (shouldExclude(relPath)) return 0;
  const stat = fs.statSync(srcPath);
  if (stat.isDirectory()) {
    fs.mkdirSync(destPath, { recursive: true });
    let totalBytes = 0;
    for (const child of fs.readdirSync(srcPath)) {
      totalBytes += copyFiltered(
        path.join(srcPath, child),
        path.join(destPath, child),
        relPath ? path.join(relPath, child) : child
      );
    }
    return totalBytes;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
  return stat.size;
}

function collectFiles(rootDir, currentDir = rootDir, list = []) {
  for (const name of fs.readdirSync(currentDir)) {
    const fullPath = path.join(currentDir, name);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      collectFiles(rootDir, fullPath, list);
    } else {
      list.push(path.relative(rootDir, fullPath).split(path.sep).join('/'));
    }
  }
  return list;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function run() {
  fs.rmSync(bundleDir, {
    recursive: true,
    force: true,
  });
  fs.mkdirSync(bundleDir, { recursive: true });

  let totalBytes = 0;
  for (const entry of ROOT_INCLUDE) {
    const src = path.join(repoRoot, entry);
    if (!fs.existsSync(src)) continue;
    totalBytes += copyFiltered(src, path.join(bundleDir, entry), entry);
  }

  // Pastikan folder runtime kosong siap pakai dengan catatan .gitkeep
  for (const runtimeSub of [
    'packages/web-automation/spse/runtime/packages',
    'packages/web-automation/spse/runtime/tender',
    'packages/web-automation/spse/runtime/session-locks',
  ]) {
    const dir = path.join(bundleDir, runtimeSub);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '.gitkeep'), '');
  }

  // Audit keamanan: pastikan tidak ada file rahasia / kredensial lokal yang ikut terbawa
  const exportedFiles = collectFiles(bundleDir);
  const leaked = exportedFiles.filter((rel) => FORBIDDEN_SECRET_PATTERNS.some((re) => re.test(rel)));
  if (leaked.length > 0) {
    fs.rmSync(bundleDir, {
      recursive: true,
      force: true,
    });
    throw new Error(`Export dibatalkan! File rahasia terdeteksi: ${leaked.join(', ')}`);
  }

  console.log(`\n✔ Bundle folder siap : ${bundleDir}`);
  console.log(`  Jumlah file        : ${exportedFiles.length}`);
  console.log(`  Ukuran uncompressed: ${formatBytes(totalBytes)}`);

  if (createZip) {
    fs.rmSync(zipPath, { force: true });
    execFileSync('zip', ['-rq', zipPath, bundleName], { cwd: outRoot });
    const zipStat = fs.statSync(zipPath);
    console.log(`✔ File ZIP siap kirim: ${zipPath} (${formatBytes(zipStat.size)})`);
  }

  console.log('\nAudit keamanan: 0 file .env / .auth / .local / runtime / laporan besar ikut terbawa.\n');
}

try {
  run();
} catch (error) {
  console.error(`Gagal membuat bundle starter: ${error.message}`);
  process.exit(1);
}
