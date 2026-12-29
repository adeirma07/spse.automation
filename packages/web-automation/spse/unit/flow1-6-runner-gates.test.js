import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertFlowStartStatus,
  FLOW6_SPEC_BATCHES,
  resolveResumeFlow,
  usesTrainingSession,
} from '../utils/flow1-6-runner-gates.js';

test('resume memilih flow dari status final maupun parsial', () => {
  assert.equal(resolveResumeFlow('SENT_TO_UKPBJ'), 2);
  assert.equal(resolveResumeFlow('POKJA_1_APPROVED'), 3);
  assert.equal(resolveResumeFlow('FLOW5_PROVIDER_QUESTIONS_SENT'), 5);
  assert.equal(resolveResumeFlow('FLOW6_TECHNICAL_SENT'), 6);
  assert.equal(resolveResumeFlow('FLOW6_SUBMISSION_COMPLETED'), null);
  assert.throws(() => resolveResumeFlow('UNKNOWN'), /tidak dapat di-resume/);
});

test('boundary manual menolak status yang terlalu maju atau terlalu awal', () => {
  assert.equal(assertFlowStartStatus(3, 'POKJA_1_APPROVED'), 'POKJA_1_APPROVED');
  assert.throws(
    () => assertFlowStartStatus(3, 'ACCEPTED_BY_PROVIDER'),
    /tidak boleh dimulai/
  );
  assert.throws(
    () => assertFlowStartStatus(6, 'SENT_TO_POKJA'),
    /tidak boleh dimulai/
  );
});

test('lock sesi hanya diperlukan jika rentang menyentuh Flow 4-6', () => {
  assert.equal(usesTrainingSession(1, 3), false);
  assert.equal(usesTrainingSession(1, 4), true);
  assert.equal(usesTrainingSession(5, 6), true);
});

test('Flow 6 selalu menjalankan qualification sebelum offer', () => {
  assert.deepEqual(FLOW6_SPEC_BATCHES, [
    ['spse/tests/e2e/flow6-qualification.spec.js'],
    ['spse/tests/e2e/flow6-offer.spec.js'],
  ]);
  assert.equal(Object.isFrozen(FLOW6_SPEC_BATCHES), true);
  assert.equal(FLOW6_SPEC_BATCHES.every(Object.isFrozen), true);
});
