import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REQUIRED_EVALUATION_SECTION_KEYS,
  assertEvaluationCompleted,
} from '../utils/evaluation-completion.js';

function completedEvidence() {
  return REQUIRED_EVALUATION_SECTION_KEYS.map((key) => ({
    key,
    available: true,
    requirementCount: 2,
    persistedUncheckedCount: 0,
    persisted: true,
    passedSelection: key === 'price' ? true : null,
    saveSubmitted: true,
    alreadyPersisted: false,
    response: { status: 200, },
  }));
}

test('menerima empat bagian evaluasi yang terbukti tersimpan', () => {
  assert.equal(assertEvaluationCompleted(completedEvidence()), true);
});

test('menolak ketika salah satu dari empat bagian evaluasi hilang', () => {
  const evidence = completedEvidence().filter(
    ({ key }) => key !== 'technical'
  );
  assert.throws(
    () => assertEvaluationCompleted(evidence),
    /technical tidak tersedia/
  );
});

test('menolak persyaratan yang belum tersimpan sebagai terpenuhi', () => {
  const evidence = completedEvidence();
  const administration = evidence.find(
    ({ key }) => key === 'administration'
  );
  administration.persistedUncheckedCount = 1;
  administration.persisted = false;

  assert.throws(
    () => assertEvaluationCompleted(evidence),
    /administration masih memiliki 1 persyaratan belum terpenuhi/
  );
});

test('menolak evaluasi harga yang tidak tersimpan sebagai Lulus', () => {
  const evidence = completedEvidence();
  const price = evidence.find(({ key }) => key === 'price');
  price.passedSelection = false;
  price.persisted = false;

  assert.throws(
    () => assertEvaluationCompleted(evidence),
    /price belum terbukti tersimpan|harga belum tersimpan dengan hasil Lulus/
  );
});

test('menolak respons HTTP gagal atau penyimpanan yang tidak terbukti', () => {
  const failedResponse = completedEvidence();
  failedResponse[0].response.status = 500;
  assert.throws(
    () => assertEvaluationCompleted(failedResponse),
    /tidak memiliki respons HTTP sukses/
  );

  const missingSubmission = completedEvidence();
  missingSubmission[0].saveSubmitted = false;
  missingSubmission[0].alreadyPersisted = false;
  missingSubmission[0].response = null;
  assert.throws(
    () => assertEvaluationCompleted(missingSubmission),
    /tidak dikirim dan belum terbukti tersimpan sebelumnya/
  );
});

test('menolak evidence duplikat dan bagian tidak dikenal', () => {
  const duplicate = completedEvidence();
  duplicate.push({ ...duplicate[0], });
  assert.throws(
    () => assertEvaluationCompleted(duplicate),
    /tercatat lebih dari sekali/
  );

  const unknown = completedEvidence();
  unknown.push({
    key: 'extra',
    available: true,
    requirementCount: 1,
    persistedUncheckedCount: 0,
    persisted: true,
  });
  assert.throws(
    () => assertEvaluationCompleted(unknown),
    /bagian tidak dikenal: extra/
  );
});
