import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertEvaluationStageCapabilities,
  inspectEvaluationStageCapabilities,
} from '../utils/evaluation-stage-capabilities.js';

test('mendeteksi kontrol Simpan pada UI negosiasi saat ini', () => {
  const evidence = inspectEvaluationStageCapabilities('stage5', [
    {
      tag: 'button',
      text: 'Simpan',
      id: 'simpan',
    },
  ]);

  assert.deepEqual(evidence.missingCapabilities, []);
  assert.equal(assertEvaluationStageCapabilities(evidence), true);
});

test('kontrol upload generik tidak dianggap sebagai BAHN atau BAHP', () => {
  const negotiation = inspectEvaluationStageCapabilities('flow8', [
    {
      tag: 'button',
      text: 'Upload',
    },
  ]);
  const winner = inspectEvaluationStageCapabilities('flow9', [
    {
      tag: 'input',
      type: 'file',
      name: 'dokumen',
    },
  ]);

  assert.deepEqual(negotiation.missingCapabilities, ['negotiationSave']);
  assert.deepEqual(winner.missingCapabilities, ['winnerSubmit']);
  assert.throws(
    () => assertEvaluationStageCapabilities(winner),
    /winnerSubmit/
  );
});

test('kontrol wajib yang hidden atau disabled tidak dianggap tersedia', () => {
  const evidence = inspectEvaluationStageCapabilities('flow8', [
    {
      tag: 'button',
      text: 'Simpan',
      visible: false,
    },
    {
      tag: 'button',
      text: 'Simpan',
      disabled: true,
    },
  ]);
  assert.deepEqual(evidence.missingCapabilities, ['negotiationSave']);
});
