import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../utils/package-stage-session.js';

function schedule(overrides = {}) {
  return {
    packageId: 'PACKAGE-001',
    stageName: 'Pemberian Penjelasan',
    start: '26-08-2026 08:00',
    end: '26-08-2026 16:00',
    sessionTime: '26-08-2026 12:00',
    scheduleUrl: 'https://example.test/spse/nontender/PACKAGE-001/jadwal',
    sessionNumber: 25,
    ...overrides,
  };
}

test('Aktivasi default memakai waktu turunan dari jadwal paket', async () => {
  const calls = [];
  const sessionPage = {
    async activateForPackageStage(sessionNumber, packageId, stageName) {
      calls.push({
        sessionNumber,
        packageId,
        stageName,
      });
      return schedule({
        sessionNumber,
        packageId,
        stageName,
      });
    },
    async readPackageStageSchedule() {
      throw new Error('Tidak boleh dipanggil tanpa override.');
    },
    async activateAndSetTime() {
      throw new Error('Tidak boleh dipanggil tanpa override.');
    },
  };

  const result = await activatePackageStageSession({
    sessionPage,
    sessionNumber: 25,
    packageId: 'PACKAGE-001',
    stageName: 'Pemberian Penjelasan',
  });

  assert.deepEqual(calls, [{
    sessionNumber: 25,
    packageId: 'PACKAGE-001',
    stageName: 'Pemberian Penjelasan',
  }]);
  assert.equal(result.derivedSessionTime, '26-08-2026 12:00');
  assert.equal(result.appliedSessionTime, '26-08-2026 12:00');
  assert.equal(result.timeSource, 'package_schedule');
});

test('Override waktu tetap membaca jadwal paket dan mencatat sumbernya', async () => {
  const calls = [];
  const sessionPage = {
    async activateForPackageStage() {
      throw new Error('Path otomatis tidak digunakan saat ada override.');
    },
    async readPackageStageSchedule(packageId, stageName) {
      calls.push({
        action: 'read',
        packageId,
        stageName,
      });
      return schedule({
        packageId,
        stageName,
      });
    },
    async activateAndSetTime(sessionNumber, dateTime, options) {
      calls.push({
        action: 'activate',
        sessionNumber,
        dateTime,
        options,
      });
    },
  };

  const result = await activatePackageStageSession({
    sessionPage,
    sessionNumber: 31,
    packageId: 'PACKAGE-002',
    stageName: 'Upload Dokumen Penawaran',
    timeOverride: '26-08-2026 10:30',
  });

  assert.equal(calls[0].action, 'read');
  assert.deepEqual(calls[1], {
    action: 'activate',
    sessionNumber: 31,
    dateTime: '26-08-2026 10:30',
    options: { stageName: 'tahap Upload Dokumen Penawaran paket yang dipilih', },
  });
  assert.equal(result.derivedSessionTime, '26-08-2026 12:00');
  assert.equal(result.appliedSessionTime, '26-08-2026 10:30');
  assert.equal(result.timeSource, 'explicit_override');
});

test('Evidence jadwal memakai key flow yang konsisten', () => {
  const activation = {
    ...schedule(),
    derivedSessionTime: '26-08-2026 12:00',
    appliedSessionTime: '26-08-2026 12:00',
    timeSource: 'package_schedule',
  };
  const evidence = buildPackageStageScheduleEvidence(
    'flow5',
    activation,
    '2026-08-24T12:00:00.000Z'
  );

  assert.deepEqual(evidence, {
    flow5Session: 25,
    flow5SchedulePackageId: 'PACKAGE-001',
    flow5ScheduleStage: 'Pemberian Penjelasan',
    flow5ScheduleStart: '26-08-2026 08:00',
    flow5ScheduleEnd: '26-08-2026 16:00',
    flow5ScheduleDerivedSessionTime: '26-08-2026 12:00',
    flow5SessionTime: '26-08-2026 12:00',
    flow5SessionTimeSource: 'package_schedule',
    flow5ScheduleUrl:
      'https://example.test/spse/nontender/PACKAGE-001/jadwal',
    flow5ScheduleAlignedAt: '2026-08-24T12:00:00.000Z',
  });
});

test('Helper menolak dependency dan key flow yang tidak valid', async () => {
  await assert.rejects(
    activatePackageStageSession({
      sessionPage: {},
      sessionNumber: 25,
      packageId: 'PACKAGE-001',
      stageName: 'Pemberian Penjelasan',
    }),
    /TrainingSessionPage wajib tersedia/
  );
  assert.throws(
    () => buildPackageStageScheduleEvidence('tahap-5', schedule()),
    /Key flow tidak valid/
  );
});
