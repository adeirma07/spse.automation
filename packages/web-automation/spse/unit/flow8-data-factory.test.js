import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow8Data } from '../fixtures/data/flow8.data.js';

test('Flow 8 memakai sesi privat dan data eksplisit', () => {
  const data = createFlow8Data({}, {
    SPSE_FLOW8_SESSION: '35',
    SPSE_FLOW8_PROVIDER_QUERY: 'PENYEDIA UJI',
    SPSE_FLOW8_FINAL_ITEM_PRICE: '8000000',
  });
  assert.equal(data.sessionNumber, 35);
  assert.equal(data.providerQuery, 'PENYEDIA UJI');
  assert.equal(data.finalItemPrice, 8_000_000);
});

test('Flow 8 menolak sesi publik dan harga tidak valid', () => {
  assert.throws(
    () => createFlow8Data({ sessionNumber: 25 }),
    /30 sampai 39/
  );
  for (const finalItemPrice of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(
      () => createFlow8Data({ finalItemPrice }),
      /bilangan bulat positif yang aman/
    );
  }
});
