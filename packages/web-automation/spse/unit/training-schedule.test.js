import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertDateTimeRangeWithinStage,
  assertDateTimeWithinStage,
  assertStageStartsAfterPreviousEnd,
  deriveSessionTimeWithinStage,
} from '../utils/training-schedule.js';

test('Waktu sesi menerima batas tahap dan menolak waktu di luar tahap', () => {
  for (const dateTime of ['26-08-2026 08:00', '26-08-2026 16:00']) {
    assert.equal(assertDateTimeWithinStage({
      stageName: 'Klarifikasi dan Negosiasi',
      stageStart: '26-08-2026 08:00',
      stageEnd: '26-08-2026 16:00',
      dateTime,
    }).withinStage, true);
  }
  assert.throws(() => assertDateTimeWithinStage({
    stageName: 'Klarifikasi dan Negosiasi',
    stageStart: '26-08-2026 08:00',
    stageEnd: '26-08-2026 16:00',
    dateTime: '26-08-2026 16:01',
  }), /harus berada di dalam/);
});

test('Waktu sesi Flow 4 diambil dari titik tengah jadwal paket', () => {
  assert.equal(
    deriveSessionTimeWithinStage(
      '26-08-2026 08:00',
      '26-08-2026 16:00'
    ),
    '26-08-2026 12:00'
  );
});

test('Perhitungan waktu sesi mendukung tahap yang melewati pergantian hari', () => {
  assert.equal(
    deriveSessionTimeWithinStage(
      '26-08-2026 23:00',
      '27-08-2026 01:00'
    ),
    '27-08-2026 00:00'
  );
});

test('Perhitungan waktu sesi menolak tanggal dan rentang yang tidak valid', () => {
  assert.throws(
    () => deriveSessionTimeWithinStage(
      '31-02-2026 08:00',
      '31-02-2026 16:00'
    ),
    /bukan tanggal dan waktu yang valid/
  );
  assert.throws(
    () => deriveSessionTimeWithinStage(
      '26-08-2026 16:00',
      '26-08-2026 08:00'
    ),
    /Rentang jadwal paket tidak valid/
  );
});

test('Pengumuman Pemenang harus dimulai setelah Penetapan Pemenang selesai', () => {
  assert.deepEqual(
    assertStageStartsAfterPreviousEnd({
      previousStageName: 'Penetapan Pemenang',
      previousEnd: '26-08-2026 12:00',
      stageName: 'Pengumuman Pemenang',
      stageStart: '26-08-2026 12:01',
    }),
    {
      previousStageName: 'Penetapan Pemenang',
      previousEnd: '26-08-2026 12:00',
      stageName: 'Pengumuman Pemenang',
      stageStart: '26-08-2026 12:01',
      relation: 'starts_after_previous_end',
      gapMinutes: 1,
      nonOverlapping: true,
    }
  );
});

test('Pengumuman Pemenang menolak jadwal yang sama atau beririsan', () => {
  for (const stageStart of [
    '26-08-2026 12:00',
    '26-08-2026 11:59',
  ]) {
    assert.throws(
      () => assertStageStartsAfterPreviousEnd({
        previousStageName: 'Penetapan Pemenang',
        previousEnd: '26-08-2026 12:00',
        stageName: 'Pengumuman Pemenang',
        stageStart,
      }),
      /harus setelah.*tidak boleh beririsan/
    );
  }
});

test('Undangan pembuktian wajib berada di dalam jadwal tahap', () => {
  assert.equal(assertDateTimeRangeWithinStage({
    stageName: 'Pembuktian Kualifikasi',
    stageStart: '26-08-2026 08:00',
    stageEnd: '26-08-2026 16:00',
    rangeName: 'Undangan pembuktian',
    rangeStart: '26-08-2026 08:00',
    rangeEnd: '26-08-2026 16:00',
  }).withinStage, true);

  assert.throws(() => assertDateTimeRangeWithinStage({
    stageName: 'Pembuktian Kualifikasi',
    stageStart: '26-08-2026 08:00',
    stageEnd: '26-08-2026 16:00',
    rangeName: 'Undangan pembuktian',
    rangeStart: '26-08-2026 07:59',
    rangeEnd: '26-08-2026 12:00',
  }), /harus berada di dalam/);
});
