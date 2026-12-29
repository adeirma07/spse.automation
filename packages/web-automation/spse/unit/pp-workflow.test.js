import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertPpIdentity,
  assertPpPrivateSession,
  assertPpScheduleStages,
  assertPpStagingUrl,
  buildPpSchedule,
  buildPpSetupTime,
  ensurePpStagingLanding,
  PP_SCHEDULE_STAGES,
} from '../utils/pp-workflow.js';
import { createProcurementOfficerData } from '../fixtures/data/non-tender.data.js';
import { loadActorConfig } from '../config/runtime-config.js';
import { ProcurementOfficerPage } from '../pom/paket/procurement-officer.page.js';
import {
  assessNonTenderCreateRoute,
  formatNonTenderRouteFailure,
} from '../utils/non-tender-route-health.js';

const actor = {
  displayName: 'SPSE TEST PP - Pokja Pemilihan',
  organization: 'KOTA CIREBON',
  workUnit: 'DINAS PERHUBUNGAN',
};
const header = 'SPSE TEST PP - Pokja Pemilihan - PP - Kota Cirebon - DINAS PERHUBUNGAN';

test('PP host guard hanya menerima HTTPS staging-2 /spse', () => {
  assert.equal(assertPpStagingUrl('https://pengadaan-stg-2.eproc.dev/spse/home').pathname, '/spse/home');
  for (const url of [
    'https://pengadaan.eproc.dev/spse/home?token=DO-NOT-LOG',
    'http://pengadaan-stg-2.eproc.dev/spse/home',
    'https://pengadaan-stg-2.eproc.dev.evil.test/spse/home',
    'https://pengadaan-stg-2.eproc.dev/spse-other',
    'https://pengadaan-stg-2.eproc.dev:8443/spse/home',
    'https://user:secret@pengadaan-stg-2.eproc.dev/spse/home',
    '/spse/home',
  ]) {
    assert.throws(() => assertPpStagingUrl(url), error => {
      assert.doesNotMatch(error.message, /DO-NOT-LOG|secret/);
      return true;
    });
  }
});

test('PP role tidak tertukar dengan nama tampilan Pokja atau role PPK', () => {
  assert.equal(assertPpIdentity(header, actor).verified, true);
  for (const wrong of [
    header.replace(' - PP - ', ' - PPK - '),
    header.replace(' - PP - ', ' - Pokja - '),
    header.replace('Kota Cirebon', 'KABUPATEN CIREBON'),
    header.replace('DINAS PERHUBUNGAN', 'DINAS KESEHATAN'),
    `OTHER ${header}`,
  ]) assert.throws(() => assertPpIdentity(wrong, actor));
  assert.throws(() => assertPpIdentity(header, {
    ...actor,
    displayName: ''
  }));
});

test('PP lima tahap harus tepat, berurutan, tanpa duplikat atau label Pokja', () => {
  assert.equal(assertPpScheduleStages([...PP_SCHEDULE_STAGES]), true);
  for (const names of [
    null,
    PP_SCHEDULE_STAGES.slice(1),
    [...PP_SCHEDULE_STAGES].reverse(),
    [...PP_SCHEDULE_STAGES, 'Pengumuman Pemenang'],
    PP_SCHEDULE_STAGES.map((name, index) => index === 2 ? 'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga' : name),
    PP_SCHEDULE_STAGES.map((name, index) => index === 2 ? PP_SCHEDULE_STAGES[1] : name),
  ]) assert.throws(() => assertPpScheduleStages(names));
});

test('PP evaluasi hari ini Jakarta, termasuk batas hari UTC dan pergantian tahun', () => {
  for (const [instant, expected] of [
    ['2026-09-02T16:59:00Z', '2026-09-02'],
    ['2026-09-02T17:01:00Z', '2026-09-03'],
    ['2026-12-31T17:01:00Z', '2027-01-01'],
    ['2028-02-28T17:01:00Z', '2028-02-29'],
  ]) {
    const ranges = buildPpSchedule({ now: new Date(instant) });
    const date = ranges[2].start;
    const actual = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    assert.equal(actual, expected);
    assert.equal(ranges.length, 5);
    assert.deepEqual(ranges.map(range => range.stageName), PP_SCHEDULE_STAGES);
    ranges.forEach((range, index) => {
      assert.ok(range.start < range.end);
      if (index) assert.ok(range.start > ranges[index - 1].end);
    });
  }
  assert.throws(() => buildPpSchedule({ now: new Date('invalid') }));
});

test('PP memakai sesi privat dan waktu setup sebelum tahap upload', () => {
  assert.equal(assertPpPrivateSession('30'), 30);
  assert.equal(assertPpPrivateSession(39), 39);
  for (const value of [29, 40, 'abc', 30.5]) {
    assert.throws(() => assertPpPrivateSession(value), /30 sampai 39/);
  }
  assert.equal(
    buildPpSetupTime({ now: new Date('2026-09-05T03:00:00+07:00'), }),
    '03-09-2026 07:00'
  );
});

test('PP fixture memisahkan organisasi login dan satker RUP, RUP index tervalidasi', () => {
  const data = createProcurementOfficerData({});
  assert.equal(data.selection.loginOrganization, 'KOTA CIREBON');
  assert.equal(data.selection.loginWorkUnit, 'DINAS PERHUBUNGAN');
  assert.equal(data.selection.satkerQuery, 'DINAS KESEHATAN');
  assert.equal(data.selection.metodeLabel, 'Pengadaan Langsung');
  assert.equal(data.package.kbkiItems.reduce((sum, item) => sum + item.harga, 0), 2_000_000);
  assert.equal(data.documents.supportingHps, data.documents.preparation);
  for (const value of ['0', '-1', 'abc', '1.5']) {
    assert.throws(() => createProcurementOfficerData({ SPSE_PPK_PP_RUP_INDEX: value }));
  }
});

test('Credential PP tidak mengambil credential PPK atau Pokja', () => {
  assert.throws(() => loadActorConfig('procurementOfficer', {
    SPSE_PPK_PP_USERNAME: 'ppk@example.test',
    SPSE_PPK_PP_PASSWORD: 'test',
  }), /SPSE_PP_USERNAME/);
  const config = loadActorConfig('procurementOfficer', {
    SPSE_PP_USERNAME: 'pp@example.test',
    SPSE_PP_PASSWORD: 'test',
  });
  assert.equal(config.actor, 'procurementOfficer');
  assert.equal(config.displayName, actor.displayName);
});

test('PP page menolak origin salah sebelum membaca DOM', async () => {
  const page = new ProcurementOfficerPage({
    url: () => 'https://pengadaan.eproc.dev/spse/home',
    locator: () => { throw new Error('DOM tidak boleh dibaca'); },
  }, actor);
  await assert.rejects(() => page.inspectPage(), /staging-2/);
});

test('PP page menolak header duplikat', async () => {
  const page = new ProcurementOfficerPage({
    url: () => 'https://pengadaan-stg-2.eproc.dev/spse/home',
    locator: () => ({ count: async () => 2 }),
  }, actor);
  await assert.rejects(() => page.inspectPage(), /tidak unik/);
});

test('PP landing memperbaiki hanya redirect home yang dikenal tanpa query SSO', async () => {
  let current = 'https://pengadaan.eproc.dev/spse/home?token=DO-NOT-COPY';
  const visited = [];
  const page = {
    url: () => current,
    goto: async url => {
      visited.push(url);
      current = url;
    },
  };
  const landing = await ensurePpStagingLanding(page);
  assert.deepEqual(visited, ['https://pengadaan-stg-2.eproc.dev/spse/home']);
  assert.equal(landing.origin, 'https://pengadaan-stg-2.eproc.dev');
  await ensurePpStagingLanding(page);
  assert.equal(visited.length, 1);
});

test('PP landing menolak host lain, path aksi, dan redirect yang tetap salah', async () => {
  for (const url of [
    'https://untrusted.test/spse/home',
    'https://pengadaan.eproc.dev/spse/action/create',
  ]) {
    await assert.rejects(() => ensurePpStagingLanding({
      url: () => url,
      goto: () => { throw new Error('Tidak boleh navigasi'); },
    }), /staging-2/);
  }
  await assert.rejects(() => ensurePpStagingLanding({
    url: () => 'https://pengadaan.eproc.dev/spse/home',
    goto: async () => {},
  }), /staging-2/);
});

test('Route pembuatan paket membedakan upstream, otorisasi, dan URL aman', () => {
  const upstream = assessNonTenderCreateRoute({
    status: 502,
    url: 'https://pengadaan-stg-2.eproc.dev/spse/rencananontender?token=RAHASIA',
    headers: {
      'cf-ray': 'ray-test',
      'x-request-id': 'request-test',
      cookie: 'DO-NOT-REPORT',
    },
  });
  assert.deepEqual(upstream, {
    status: 502,
    url: 'https://pengadaan-stg-2.eproc.dev/spse/rencananontender',
    rayId: 'ray-test',
    requestId: 'request-test',
    available: false,
    retryable: true,
    category: 'UPSTREAM_GATEWAY',
  });
  assert.equal(assessNonTenderCreateRoute({
    status: 403,
    url: 'https://pengadaan-stg-2.eproc.dev/spse/rencananontender',
  }).category, 'AUTHORIZATION');
  assert.equal(assessNonTenderCreateRoute({
    status: 404,
    url: 'https://pengadaan-stg-2.eproc.dev/spse/rencananontender',
  }).retryable, false);
  assert.equal(assessNonTenderCreateRoute({
    status: 200,
    url: 'https://pengadaan-stg-2.eproc.dev/spse/rencananontender',
  }).available, true);
  const report = formatNonTenderRouteFailure([upstream]);
  assert.match(report, /HTTP 502 UPSTREAM_GATEWAY/);
  assert.doesNotMatch(report, /RAHASIA|DO-NOT-REPORT/);
});
