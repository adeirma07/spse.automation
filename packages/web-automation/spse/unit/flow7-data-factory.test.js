import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow7Data } from '../fixtures/data/flow7.data.js';

test('Flow 7 memakai Sesi privat #30 dan provider manifest-driven', () => {
  const data = createFlow7Data({}, {});
  assert.equal(data.sessionNumber, 30);
  assert.equal(data.providerQuery, undefined);
  assert.equal(Object.isFrozen(data), true);
  assert.equal(Object.isFrozen(data.invitation), true);
});

test('Flow 7 menerima Sesi 30-39 dan menolak sesi publik lama', () => {
  assert.equal(createFlow7Data({ sessionNumber: 39, }, {}).sessionNumber, 39);
  assert.throws(
    () => createFlow7Data({ sessionNumber: 25, }, {}),
    /30 sampai 39/
  );
});

test('Flow 7 mengabaikan ID kelas kosong pada jalur Legacy', () => {
  const data = createFlow7Data({}, {
    SPSE_TRAINING_SESSION_ID: '',
    SPSE_FLOW7_SESSION_NUMBER: '31',
  });
  assert.equal(data.sessionNumber, 31);
});
