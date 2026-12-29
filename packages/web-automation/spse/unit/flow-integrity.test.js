import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FlowIntegrityError,
  assertPackageIdentity,
  buildScheduleAnchoredAtEvaluation,
  buildSequentialSchedule,
  validateHpsAgainstPagu,
  validateScheduleRanges,
  validateUniquePokjaMembers,
} from '../utils/flow-integrity.js';

test('jadwal paket menempatkan Evaluasi pada hari ini di Asia/Jakarta', () => {
  const ranges = buildScheduleAnchoredAtEvaluation({ now: new Date('2026-09-02T17:30:00.000Z'), });
  assert.deepEqual(
    ranges.map(({ start }) => [
      start.getFullYear(),
      start.getMonth() + 1,
      start.getDate(),
    ]),
    [
      [2026, 9, 1],
      [2026, 9, 2],
      [2026, 9, 3],
      [2026, 9, 4],
      [2026, 9, 5],
      [2026, 9, 6],
      [2026, 9, 7],
      [2026, 9, 8],
      [2026, 9, 9],
    ]
  );
  assert.equal(ranges[2].start.getHours(), 8);
  assert.equal(ranges[2].end.getHours(), 16);
});

test('anchor jadwal menolak tanggal, zona waktu, dan index Evaluasi invalid', () => {
  assert.throws(
    () => buildScheduleAnchoredAtEvaluation({ now: new Date('invalid') }),
    /Waktu acuan/
  );
  assert.throws(
    () => buildScheduleAnchoredAtEvaluation({ timeZone: 'Mars/Olympus' }),
    /Zona waktu/
  );
  assert.throws(
    () => buildScheduleAnchoredAtEvaluation({ evaluationStageIndex: 9 }),
    /Index tahap Evaluasi/
  );
});

test('HPS harus positif, tidak melebihi pagu, dan pagu melewati minimum', () => {
  assert.deepEqual(validateHpsAgainstPagu({
    hps: 10_000_000_000,
    pagu: 10_000_000_001,
    minimumPagu: 10_000_000_000,
  }), {
    hps: 10_000_000_000,
    pagu: 10_000_000_001,
  });
  assert.throws(() => validateHpsAgainstPagu({
    hps: 0,
    pagu: 1,
  }), FlowIntegrityError);
  assert.throws(() => validateHpsAgainstPagu({
    hps: 2,
    pagu: 1,
  }), FlowIntegrityError);
  assert.throws(() => validateHpsAgainstPagu({
    hps: 1,
    pagu: 10_000_000_000,
    minimumPagu: 10_000_000_000,
  }), FlowIntegrityError);
});

test('tiga anggota Pokja wajib memakai akun dan index unik', () => {
  const members = [1, 2, 3].map((index) => ({
    index,
    username: `pokja-${index}`,
  }));
  assert.equal(validateUniquePokjaMembers(members), members);
  assert.throws(() => validateUniquePokjaMembers([
    members[0],
    {
      index: 2,
      username: members[0].username.toUpperCase(),
    },
    members[2],
  ]), /duplikat/i);
});

test('identitas paket tidak boleh dikoreksi diam-diam', () => {
  assert.equal(assertPackageIdentity({
    expectedId: 'A',
    actualId: 'A',
  }), 'A');
  assert.throws(() => assertPackageIdentity({
    expectedId: 'A',
    actualId: 'B',
    packageName: 'Paket uji',
  }), /tidak sama/i);
});

test('jadwal sembilan tahap valid harus berurutan tanpa overlap', () => {
  const ranges = buildSequentialSchedule({
    baseDate: new Date(2026, 7, 6),
    firstDayOffset: 1,
    stageCount: 9,
    startHour: 8,
    endHour: 16,
  });
  assert.equal(validateScheduleRanges(ranges).length, 9);
});

test('jadwal menolak durasi nol dan Pengumuman sebelum Penetapan selesai', () => {
  const valid = buildSequentialSchedule({
    baseDate: new Date(2026, 7, 6),
    firstDayOffset: 1,
    stageCount: 9,
    startHour: 8,
    endHour: 16,
  });
  assert.throws(() => validateScheduleRanges([
    {
      start: valid[0].start,
      end: valid[0].start,
    },
    ...valid.slice(1),
  ]), /harus sebelum/i);
  assert.throws(() => validateScheduleRanges([
    ...valid.slice(0, 6),
    {
      ...valid[6],
      start: valid[5].end
    },
    ...valid.slice(7),
  ]), /Pengumuman Pemenang harus setelah/i);
});

const sharedStages = [
  'Pembukaan Dokumen Penawaran',
  'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
  'Pembuktian Kualifikasi',
  'Klarifikasi dan Negosiasi Teknis dan Harga',
  'Penetapan Pemenang',
];
function sharedSchedule(announcementStart) {
  return [...sharedStages.map(stageName => ({
    stageName,
    start: new Date(2026, 7, 31, 8),
    end: new Date(2026, 7, 31, 16),
  })), {
    stageName: 'Pengumuman Pemenang',
    start: announcementStart,
    end: new Date(2026, 8, 1, 16),
  }];
}
test('AC: kelima tahap boleh memakai rentang yang identik', () => {
  assert.equal(validateScheduleRanges(sharedSchedule(new Date(2026, 7, 31, 16, 1)), { expectedCount: 6, }).length, 6);
});
test('AC: Pengumuman dibandingkan dengan akhir Penetapan, bukan posisi array', () => {
  for (const minute of [-1, 0]) {
    const ranges = sharedSchedule(new Date(2026, 7, 31, 16, minute)).reverse();
    assert.throws(() => validateScheduleRanges(ranges, { expectedCount: 6 }), /harus setelah/);
  }
  assert.equal(validateScheduleRanges(sharedSchedule(new Date(2026, 7, 31, 16, 1)).reverse(), { expectedCount: 6, }).length, 6);
});
test('kesamaan antartahap tidak mengizinkan durasi nol atau terbalik', () => {
  for (const end of [new Date(2026, 7, 31, 8), new Date(2026, 7, 31, 7)]) {
    const ranges = sharedSchedule(new Date(2026, 7, 31, 16, 1));
    ranges[0].end = end;
    assert.throws(() => validateScheduleRanges(ranges, { expectedCount: 6 }), /harus sebelum/);
  }
});
