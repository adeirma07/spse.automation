import assert from 'node:assert/strict';
import {
  describe,
  test,
} from 'node:test';
import {
  assertResumeEvidenceGates,
  assertStatusAtOrBeyond,
  getStatusesAtOrBeyond,
} from '../utils/nine-stage-runner-gates.js';

describe('nine stage runner gates', () => {
  test('status tahap dapat divalidasi pada posisi yang sama atau lebih maju', () => {
    assert.equal(
      assertStatusAtOrBeyond(
        'FLOW7_QUALIFICATION_PROVEN',
        'FLOW6_SUBMISSION_COMPLETED',
        'Tahap Evaluasi'
      ),
      'FLOW7_QUALIFICATION_PROVEN'
    );
    assert.equal(
      assertStatusAtOrBeyond(
        'FLOW11_CONTRACT_INVITATION_SENT',
        'FLOW9_WINNER_SET',
        'Tahap Pengumuman'
      ),
      'FLOW11_CONTRACT_INVITATION_SENT'
    );
    assert.deepEqual(
      getStatusesAtOrBeyond('FLOW9_WINNER_SET'),
      [
        'FLOW9_WINNER_SET',
        'FLOW10_SPPBJ_COMPLETED',
        'FLOW11_CONTRACT_DRAFT_SAVED',
        'FLOW11_CONTRACT_INVITATION_SENT',
        'FLOW11_CONTRACT_SIGNED',
      ]
    );
    assert.equal(
      assertStatusAtOrBeyond(
        'FLOW11_CONTRACT_SIGNED',
        'FLOW11_CONTRACT_SIGNED',
        'Tahap Penandatanganan Kontrak'
      ),
      'FLOW11_CONTRACT_SIGNED'
    );
    assert.throws(
      () => assertStatusAtOrBeyond(
        'FLOW11_CONTRACT_INVITATION_SENT',
        'FLOW11_CONTRACT_SIGNED',
        'Tahap Penandatanganan Kontrak'
      ),
      /membutuhkan status minimal FLOW11_CONTRACT_SIGNED/
    );
  });

  test('status yang lebih awal atau tidak dikenal ditolak', () => {
    assert.throws(
      () => assertStatusAtOrBeyond(
        'FLOW6_SUBMISSION_COMPLETED',
        'FLOW9_WINNER_SET',
        'Tahap Pengumuman'
      ),
      /membutuhkan status minimal FLOW9_WINNER_SET/
    );
    assert.throws(
      () => assertStatusAtOrBeyond(
        'STATUS_TIDAK_DIKENAL',
        'FLOW9_WINNER_SET'
      ),
      /tidak dikenal/
    );
  });

  test('resume setelah Evaluasi membutuhkan evidence Evaluasi', () => {
    assert.throws(
      () => assertResumeEvidenceGates({}, 4),
      /flow7EvaluationValidatedAt/
    );
    assert.doesNotThrow(() => assertResumeEvidenceGates(
      { flow7EvaluationValidatedAt: '2026-08-24T12:00:00.000Z', },
      4
    ));
  });

  test('resume setelah Pengumuman membutuhkan kedua evidence tanpa '
    + 'memblokir eksekusi tahap 7 itu sendiri', () => {
    const evaluationDone = { flow7EvaluationValidatedAt: '2026-08-24T12:00:00.000Z', };
    assert.doesNotThrow(
      () => assertResumeEvidenceGates(evaluationDone, 7)
    );
    assert.throws(
      () => assertResumeEvidenceGates(evaluationDone, 8),
      /flow10WinnerAnnouncementValidatedAt/
    );
    assert.doesNotThrow(() => assertResumeEvidenceGates({
      ...evaluationDone,
      flow10WinnerAnnouncementValidatedAt:
        '2026-08-24T13:00:00.000Z',
    }, 8));
  });
});
