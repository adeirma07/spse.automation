import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSessionEnvironment,
  parsePrivateSession,
  runFlowPreflight,
} from '../utils/flow1-6-preflight.js';

const credentials = {
  SPSE_UKPBJ_USERNAME: 'ukpbj@example.test',
  SPSE_UKPBJ_PASSWORD: 'secret',
  SPSE_POKJA_1_USERNAME: 'pokja1@example.test',
  SPSE_POKJA_1_PASSWORD: 'secret',
  SPSE_POKJA_2_USERNAME: 'pokja2@example.test',
  SPSE_POKJA_2_PASSWORD: 'secret',
  SPSE_POKJA_3_USERNAME: 'pokja3@example.test',
  SPSE_POKJA_3_PASSWORD: 'secret',
  SPSE_PROVIDER_USERNAME: 'provider@example.test',
  SPSE_PROVIDER_PASSWORD: 'secret',
};

test('sesi privat CLI hanya menerima nomor 30 sampai 39', () => {
  assert.equal(parsePrivateSession('30'), 30);
  assert.equal(parsePrivateSession(39), 39);
  assert.throws(() => parsePrivateSession(29), /30 sampai 39/);
  assert.throws(() => parsePrivateSession(40), /30 sampai 39/);
});

test('satu sesi CLI diterapkan konsisten pada Flow 3 sampai 6', () => {
  assert.deepEqual(buildSessionEnvironment(35), {
    SPSE_TRAINING_SESSION_ID: '',
    SPSE_FLOW3_SESSION_NUMBER: '35',
    SPSE_FLOW4_SESSION_NUMBER: '35',
    SPSE_FLOW5_SESSION_NUMBER: '35',
    SPSE_FLOW6_SESSION_NUMBER: '35',
  });
});

test('preflight lengkap memvalidasi aktor, file, URL, dan sesi', async () => {
  const checks = await runFlowPreflight({
    from: 1,
    to: 6,
    environment: credentials,
    baseUrl: 'https://spse.example.test/',
    ppk: {
      username: 'ppk@example.test',
      password: 'secret',
    },
    session: 30,
    fetchImpl: async () => ({ status: 200, }),
  });
  assert.ok(checks.some((entry) => entry.includes('Base URL')));
  assert.ok(checks.some((entry) => entry.includes('Sesi privat #30')));
});

test('preflight gagal sebelum network ketika kredensial belum lengkap', async () => {
  let fetched = false;
  await assert.rejects(() => runFlowPreflight({
    from: 2,
    to: 4,
    environment: {},
    baseUrl: 'https://spse.example.test/',
    ppk: {},
    session: 30,
    fetchImpl: async () => {
      fetched = true;
      return { status: 200, };
    },
  }), /SPSE_UKPBJ_USERNAME/);
  assert.equal(fetched, false);
});
