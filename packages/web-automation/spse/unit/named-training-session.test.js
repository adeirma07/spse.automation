import { assertManifestEnvironment } from '../utils/manifest-environment.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePrivateSession, buildSessionEnvironment } from '../utils/flow1-6-preflight.js';
import { createFlow4Data } from '../fixtures/data/flow4.data.js';
import { createFlow5Data } from '../fixtures/data/flow5.data.js';
import { createFlow6Data } from '../fixtures/data/flow6.data.js';
import { createFlow7Data } from '../fixtures/data/flow7.data.js';
import { createFlow8Data } from '../fixtures/data/flow8.data.js';
import { createFlow9Data } from '../fixtures/data/flow9.data.js';
import { createFlow10Data } from '../fixtures/data/flow10.data.js';
import { createFlow11Data } from '../fixtures/data/flow11.data.js';
import { isNamedTrainingSession } from '../utils/training-session-id.js';

test('QA_Reza reaches every stage without numeric coercion', () => {
  const session = parsePrivateSession('QA_Reza');
  const environment = buildSessionEnvironment(session);
  for (const factory of [createFlow4Data, createFlow5Data, createFlow6Data,
    createFlow7Data, createFlow8Data, createFlow9Data, createFlow10Data, createFlow11Data]) {
    assert.equal(factory({}, environment).sessionNumber, 'QA_Reza');
    assert.equal(factory({ sessionNumber: 'QA_Reza' }, {}).sessionNumber, 'QA_Reza');
  }
});

test('empty named session falls back to numeric session for stages 7-11', () => {
  const environment = {
    SPSE_TRAINING_SESSION_ID: '',
    SPSE_FLOW7_SESSION_NUMBER: '31',
    SPSE_FLOW8_SESSION: '31',
    SPSE_FLOW9_SESSION: '31',
    SPSE_FLOW10_SESSION: '31',
    SPSE_FLOW11_SESSION: '31',
  };
  for (const factory of [createFlow7Data, createFlow8Data, createFlow9Data,
    createFlow10Data, createFlow11Data]) {
    assert.equal(factory({}, environment).sessionNumber, 31);
  }
});

test('named sessions reject traversal, whitespace, malformed and oversized IDs', () => {
  for (const value of ['../QA_Reza', 'QA Reza', '/tmp/session', '_QA', 'a'.repeat(65), '', null, 30]) {
    assert.equal(isNamedTrainingSession(value), false);
  }
  assert.equal(parsePrivateSession(30), 30);
  assert.throws(() => parsePrivateSession('../QA_Reza'));
});

test('resume rejects package IDs tied to an old host', () => {
  assert.throws(() => assertManifestEnvironment({ packageUrl: 'https://pengadaan-stg-2.eproc.dev/spse/paketnontender/old/edit', }, 'https://pengadaan.eproc.dev/spse/login'), /Manifest packageUrl/);
  assert.doesNotThrow(() => assertManifestEnvironment({ packageUrl: 'https://pengadaan.eproc.dev/spse/paketnontender/new/edit', }, 'https://pengadaan.eproc.dev/spse/login'));
});
