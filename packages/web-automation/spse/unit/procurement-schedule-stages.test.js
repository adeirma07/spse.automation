import assert from 'node:assert/strict';
import {
  describe,
  test,
} from 'node:test';
import {
  PROCUREMENT_SCHEDULE_STAGES,
  getFlowScheduleStage,
  getFlowScheduleStages,
  getProcurementScheduleStage,
} from '../utils/procurement-schedule-stages.js';

describe('procurement schedule stages', () => {
  test('memetakan sembilan tahap jadwal secara lengkap dan berurutan', () => {
    assert.equal(PROCUREMENT_SCHEDULE_STAGES.length, 9);
    assert.deepEqual(
      PROCUREMENT_SCHEDULE_STAGES.map(({ number }) => number),
      [1, 2, 3, 4, 5, 6, 7, 8, 9]
    );
    assert.equal(
      new Set(PROCUREMENT_SCHEDULE_STAGES.map(({ key }) => key)).size,
      9
    );
    assert.equal(
      new Set(PROCUREMENT_SCHEDULE_STAGES.map(({ name }) => name)).size,
      9
    );
    assert.equal(Object.isFrozen(PROCUREMENT_SCHEDULE_STAGES), true);
    assert.equal(
      PROCUREMENT_SCHEDULE_STAGES.every((stage) => Object.isFrozen(stage)),
      true
    );
    assert.deepEqual(
      PROCUREMENT_SCHEDULE_STAGES.map(({ flowNumber, key }) => (
        `${flowNumber}:${key}`
      )),
      [
        '5:explanation',
        '6:offerUpload',
        '7:evaluation',
        '7:qualificationProof',
        '8:negotiation',
        '9:winnerDetermination',
        '10:winnerAnnouncement',
        '10:sppbj',
        '11:contractSigning',
      ]
    );
  });

  test('Flow 7 mencakup Evaluasi sebelum Pembuktian Kualifikasi', () => {
    assert.deepEqual(
      getFlowScheduleStages(7).map(({ key }) => key),
      ['evaluation', 'qualificationProof']
    );
    assert.equal(
      getFlowScheduleStage(7, 'evaluation').name,
      'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga'
    );
  });

  test('Flow 10 mencakup Pengumuman Pemenang sebelum SPPBJ', () => {
    assert.deepEqual(
      getFlowScheduleStages(10).map(({ key }) => key),
      ['winnerAnnouncement', 'sppbj']
    );
    assert.equal(
      getFlowScheduleStage(10, 'winnerAnnouncement').name,
      'Pengumuman Pemenang'
    );
    assert.equal(
      getFlowScheduleStage(10, 'winnerAnnouncement').startsAfterStageKey,
      'winnerDetermination'
    );
  });

  test('menolak stage atau kombinasi flow-stage yang tidak valid', () => {
    assert.throws(
      () => getProcurementScheduleStage('unknown'),
      /tidak dikenal/
    );
    assert.throws(
      () => getFlowScheduleStages(4),
      /belum memiliki pemetaan/
    );
    assert.throws(
      () => getFlowScheduleStage(8, 'evaluation'),
      /dimiliki Flow 7/
    );
  });
});
