import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const script = `
import { env } from './packages/common-module/config/index.js';
import { createPokjaDirectAppointmentData } from './packages/web-automation/spse/fixtures/data/non-tender.data.js';
console.log(JSON.stringify({
  url: env.SPSE_PLATFORM.BASE_URL,
  ppk: env.SPSE_PLATFORM.USER.PPK.username,
  ui: process.env.SPSE_UI_MODE,
  selection: createPokjaDirectAppointmentData().selection,
}));`;

test('preproduction selects its deployment and PU fixture while preserving shell overrides', { skip: !fs.existsSync(path.join(root, '.env.preproduction')), }, () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      ENV: 'preproduction',
      SPSE_PPK_USERNAME: 'test-preproduction@example.com',
      SPSE_HPS_VALUE: '1000000',
      SPSE_RUP_NAME: 'RUP uji eksplisit',
    },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.url, 'https://pengadaan-preproduction.eproc.dev/spse');
  assert.equal(data.ppk, 'test-preproduction@example.com');
  assert.equal(data.ui, 'legacy');
  assert.equal(data.selection.loginOrganization, 'KEMENTERIAN PEKERJAAN UMUM');
  assert.equal(data.selection.loginWorkUnit, 'DIREKTORAT KESELAMATAN DAN KEBERLANJUTAN KONSTRUKSI');
  assert.equal(data.selection.satkerQuery, 'SNVT PEMBANGUNAN BENDUNGAN BBWS SERAYU OPAK');
  assert.equal(data.selection.rupName, 'RUP uji eksplisit');
});
