import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertFlow7EvaluationPrerequisite,
  getFlow7ResumableStatuses,
  resolveFlow7Provider,
} from '../utils/flow7-integrity.js';

function evaluationManifest() {
  return {
    acceptedByProvider: 'ANGSAE BARU',
    procurementPackageId: '01M1G5WJZ2EJ1FNY4B5VFVJSC2',
    flow7EvaluationValidatedAt: '2026-09-02T06:00:00.000Z',
    flow7EvaluationSchedule: {
      stageNumber: 3,
      stageKey: 'evaluation',
      packageId: '01M1G5WJZ2EJ1FNY4B5VFVJSC2',
    },
    flow7EvaluationEvidence: {
      completed: true,
      sections: [
        'qualification',
        'administration',
        'technical',
        'price',
      ].map((key) => ({
        key,
        available: true,
        requirementCount: 1,
        persistedUncheckedCount: 0,
        persisted: true,
        passedSelection: key === 'price' ? true : null,
        saveSubmitted: false,
        alreadyPersisted: true,
        response: null,
      })),
    },
  };
}

test('Flow 7 memakai Penyedia yang sudah menerima paket', () => {
  const manifest = evaluationManifest();
  assert.equal(resolveFlow7Provider(manifest), 'ANGSAE BARU');
  assert.equal(resolveFlow7Provider(manifest, 'ANGSAE BARU'), 'ANGSAE BARU');
  assert.throws(
    () => resolveFlow7Provider(manifest, 'PENYEDIA LAIN'),
    /berbeda dari Penyedia manifest/
  );
});

test('status resume Flow 7 dimulai dari submission Flow 6', () => {
  const statuses = getFlow7ResumableStatuses();
  assert.equal(statuses[0], 'FLOW6_SUBMISSION_COMPLETED');
  assert.equal(statuses.includes('FLOW7_QUALIFICATION_PROVEN'), true);
  assert.equal(statuses.includes('FLOW6_PRICE_SAVED'), false);
});

test('Pembuktian wajib memiliki Evaluasi empat bagian dan jadwal Tahap 3', () => {
  const manifest = evaluationManifest();
  assert.equal(assertFlow7EvaluationPrerequisite(manifest), true);
  manifest.flow7EvaluationEvidence.sections.splice(2, 1);
  assert.throws(
    () => assertFlow7EvaluationPrerequisite(manifest),
    /technical tidak tersedia/
  );
});

test('Pembuktian menolak evidence Evaluasi atau jadwal yang hilang', () => {
  const withoutEvidence = evaluationManifest();
  delete withoutEvidence.flow7EvaluationEvidence;
  assert.throws(
    () => assertFlow7EvaluationPrerequisite(withoutEvidence),
    /belum ditandai selesai/
  );

  const withoutSchedule = evaluationManifest();
  delete withoutSchedule.flow7EvaluationSchedule;
  assert.throws(
    () => assertFlow7EvaluationPrerequisite(withoutSchedule),
    /tidak cocok dengan Tahap 3 dan paket/
  );
});
