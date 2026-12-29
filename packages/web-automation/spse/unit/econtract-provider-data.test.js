import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFlow13Data } from '../fixtures/data/flow13.data.js';
import { createFlow14Data } from '../fixtures/data/flow14.data.js';

for (const [name, createData] of [['F13', createFlow13Data], ['F14', createFlow14Data]]) {
  test(`${name}: representative follows OAP provider; explicit fixture wins`, () => {
    const environment = { SPSE_PROVIDER_DISPLAY_NAME: 'MULTI LISENSI' };
    assert.equal(createData({}, environment).providerRepresentative, 'Direktur MULTI LISENSI');
    assert.equal(createData({ providerRepresentative: 'QA Representative' }, environment)
      .providerRepresentative, 'QA Representative');
    assert.equal(createData({}, {}).providerRepresentative, 'Direktur ANGSAE BARU');
  });
}

test('numeric private sessions work with an empty named-session setting', () => {
  const environment = {
    SPSE_TRAINING_SESSION_ID: '',
    SPSE_FLOW13_SESSION: '30',
    SPSE_FLOW14_SESSION: '30'
  };
  assert.equal(createFlow13Data({}, environment).sessionNumber, 30);
  assert.equal(createFlow14Data({}, environment).sessionNumber, 30);
});
