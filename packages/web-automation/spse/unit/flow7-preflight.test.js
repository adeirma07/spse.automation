import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { writePackageManifest } from '../utils/package-manifest.js';
import { runFlow7Preflight } from '../utils/flow7-preflight.js';

function manifestPath(status = 'FLOW6_SUBMISSION_COMPLETED') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'flow7-preflight-'));
  const output = path.join(directory, 'manifest.json');
  writePackageManifest({
    packageId: '01M1G5WJX96CXZ0VW8KA251RS1',
    packageName: 'Paket Flow 7',
    packageType: 'Non-Tender',
    metodePemilihan: 'Penunjukan Langsung',
    satker: 'DINAS KESEHATAN',
    assignedRole: 'Pokja 1',
    procurementPackageId: '01M1G5WJZ2EJ1FNY4B5VFVJSC2',
    acceptedByProvider: 'ANGSAE BARU',
    status,
  }, output);
  return output;
}

const environment = {
  SPSE_POKJA_1_USERNAME: 'pokja@example.test',
  SPSE_POKJA_1_PASSWORD: 'secret',
};

test('preflight Flow 7 menerima manifest, HTTPS, akun, dan sesi privat', () => {
  const result = runFlow7Preflight({
    manifestPath: manifestPath(),
    sessionNumber: 30,
    fromStage: 3,
    environment,
    baseUrl: 'https://spse.example.test/',
  });
  assert.equal(result.provider, 'ANGSAE BARU');
  assert.equal(result.sessionNumber, 30);
  assert.equal(result.evaluationPrerequisiteChecked, false);
});

test('preflight Flow 7 gagal cepat pada sesi, akun, URL, atau prerequisite', () => {
  const input = {
    manifestPath: manifestPath(),
    sessionNumber: 30,
    fromStage: 3,
    environment,
    baseUrl: 'https://spse.example.test/',
  };
  assert.throws(
    () => runFlow7Preflight({
      ...input,
      sessionNumber: 25,
    }),
    /30 sampai 39/
  );
  assert.throws(
    () => runFlow7Preflight({
      ...input,
      environment: {},
    }),
    /Username Pokja 1/
  );
  assert.throws(
    () => runFlow7Preflight({
      ...input,
      baseUrl: 'http://spse.test/',
    }),
    /HTTPS/
  );
  assert.throws(
    () => runFlow7Preflight({
      ...input,
      fromStage: 4,
    }),
    /Timestamp Evaluasi Flow 7/
  );
});
