import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow11Data } from '../fixtures/data/flow11.data.js';

test('Flow 11 memakai sesi privat dari environment runner', () => {
  const data = createFlow11Data({}, {
    SPSE_FLOW11_SESSION: '39',
    SPSE_FLOW10_PPK_ORGANIZATION: 'KOTA CIREBON',
    SPSE_FLOW11_CONTRACT_TIME: '03-09-2026 15:00',
  });
  assert.equal(data.sessionNumber, 39);
  assert.equal(data.ppkOrganization, 'KOTA CIREBON');
  assert.equal(data.contractTime, '03-09-2026 15:00');
});

test('Flow 11 menerima batas sesi 30 dan 39 serta menolak sesi publik', () => {
  assert.equal(createFlow11Data({ sessionNumber: 30, }).sessionNumber, 30);
  assert.equal(createFlow11Data({ sessionNumber: 39, }).sessionNumber, 39);
  for (const sessionNumber of [25, 29, 40, 30.5, 'invalid session']) {
    assert.throws(
      () => createFlow11Data({ sessionNumber, }),
      /30 sampai 39/
    );
  }
});
