import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertFlow7CanaryCoverage,
  buildFlow7CanaryMatrix,
} from '../utils/flow7-canary-matrix.js';

test('matrix canary Flow 7 mencakup baseline dan seluruh risiko utama', () => {
  const matrix = buildFlow7CanaryMatrix();
  assert.equal(assertFlow7CanaryCoverage(matrix), true);
  assert.equal(matrix.length, 5);
  assert.equal(
    matrix.find(({ id, }) => id === 'idempotent-rerun')
      .expectedRevisionDelta,
    0
  );
  assert.deepEqual(
    [...new Set(matrix.map(({ sessionNumber, }) => sessionNumber))],
    [30, 39]
  );
});

test('matrix canary menolak sesi di luar pool privat', () => {
  const matrix = buildFlow7CanaryMatrix().map((scenario) => (
    scenario.id === 'baseline-live'
      ? {
        ...scenario,
        sessionNumber: 29,
      }
      : scenario
  ));
  assert.throws(
    () => assertFlow7CanaryCoverage(matrix),
    /di luar 30-39/
  );
});
