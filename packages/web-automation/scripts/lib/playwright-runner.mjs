import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageDirectory = fileURLToPath(new URL('../../', import.meta.url));
const repositoryRoot = path.resolve(packageDirectory, '../..');
const playwrightCli = path.join(repositoryRoot, 'node_modules/@playwright/test/cli.js');
const aliasLoader = path.join(repositoryRoot, 'alias-loader.mjs');

// Kedua runner memakai satu worker dan tanpa retry agar mutasi paket tetap serial.
export function buildPlaywrightArguments(specs, { headed = false, } = {}) {
  return [
    'test',
    ...specs,
    '--project=spse',
    '--workers=1',
    '--retries=0',
    ...(headed ? ['--headed'] : []),
  ];
}

export function formatPlaywrightCommand(specs, options) {
  return `npx playwright ${buildPlaywrightArguments(specs, options).join(' ')}`;
}

export function buildPlaywrightEnvironment(overrides = {}, environment = process.env) {
  const existingNodeOptions = environment.NODE_OPTIONS || '';
  const loaderOption = `--loader=${pathToFileURL(aliasLoader).href}`;
  const nodeOptions = existingNodeOptions.includes('alias-loader.mjs')
    ? existingNodeOptions
    : `${existingNodeOptions} ${loaderOption} --no-warnings`.trim();

  return {
    ...environment,
    ...overrides,
    NODE_OPTIONS: nodeOptions,
  };
}

// Runner menentukan manifest, sesi, dan report; modul ini hanya menjalankan proses.
export function runPlaywrightSpecs(specs, { headed = false, environment = {}, } = {}) {
  const args = [playwrightCli, ...buildPlaywrightArguments(specs, { headed, })];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: packageDirectory,
      stdio: 'inherit',
      env: buildPlaywrightEnvironment(environment),
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (signal) {
        reject(new Error(`Test dihentikan oleh signal ${signal}.`));
      } else if (code !== 0) {
        reject(new Error(`Test gagal dengan exit code ${code}.`));
      } else {
        resolve();
      }
    });
  });
}
