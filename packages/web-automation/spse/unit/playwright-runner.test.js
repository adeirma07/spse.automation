import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  buildPlaywrightArguments,
  buildPlaywrightEnvironment,
} from '../../scripts/lib/playwright-runner.mjs';

test('argument runner mempertahankan urutan spec dan batas eksekusi serial', () => {
  const specs = Object.freeze([
    'spse/tests/e2e/flow6-qualification.spec.js',
    'spse/tests/e2e/flow6-offer.spec.js',
  ]);
  const args = buildPlaywrightArguments(specs, { headed: true, });
  assert.ok(args.indexOf(specs[0]) < args.indexOf(specs[1]));
  assert.ok(args.includes('--workers=1'));
  assert.ok(args.includes('--retries=0'));
  assert.ok(args.includes('--project=spse'));
  assert.ok(args.includes('--headed'));
  assert.ok(!buildPlaywrightArguments(specs).includes('--headed'));
});

test('child Node menerima manifest dan sesi baru tanpa kehilangan opsi Node pemanggil', () => {
  const environment = {
    NODE_OPTIONS: '--no-deprecation',
    SPSE_PACKAGE_MANIFEST: '/old-manifest.json',
    SPSE_TRAINING_SESSION_ID: '30',
    SPSE_RUN_REPORT_DIR: '/report',
  };
  const childEnvironment = buildPlaywrightEnvironment({
    SPSE_PACKAGE_MANIFEST: '/new-manifest.json',
    SPSE_TRAINING_SESSION_ID: 'QA_Reza',
  }, environment);
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    process.stdout.write(JSON.stringify({
      manifest: process.env.SPSE_PACKAGE_MANIFEST,
      session: process.env.SPSE_TRAINING_SESSION_ID,
      report: process.env.SPSE_RUN_REPORT_DIR,
      nodeOptions: process.env.NODE_OPTIONS,
    }));
  `], {
    env: childEnvironment,
    encoding: 'utf8',
  });
  assert.equal(child.status, 0, child.stderr);
  const result = JSON.parse(child.stdout);
  assert.equal(result.manifest, '/new-manifest.json');
  assert.equal(result.session, 'QA_Reza');
  assert.equal(result.report, '/report');
  assert.match(result.nodeOptions, /--no-deprecation/);
  assert.match(result.nodeOptions, /alias-loader\.mjs/);
  assert.equal(environment.SPSE_PACKAGE_MANIFEST, '/old-manifest.json');
});

test('runner tidak menambahkan alias loader kedua saat loader sudah dikonfigurasi', () => {
  const nodeOptions = '--loader=file:///existing/alias-loader.mjs --no-warnings';
  const result = buildPlaywrightEnvironment({}, { NODE_OPTIONS: nodeOptions, });
  assert.equal(result.NODE_OPTIONS, nodeOptions);
});
