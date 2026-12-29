import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildQualificationProofEvidence,
  readQualificationProofResult,
} from '../utils/qualification-proof.js';

test('membaca TERBUKTI dari ikon centang pada kolom B', () => {
  const evidence = buildQualificationProofEvidence({
    headers: [
      { text: 'Nama Peserta', },
      {
        text: 'B',
        title: 'Pembuktian Kualifikasi',
      },
    ],
    cells: [
      { text: 'ANGSAE BARU', },
      { html: '<i class="fa fa-check"></i>', },
    ],
  });

  assert.equal(evidence.vmsResult, 'TERBUKTI');
  assert.equal(evidence.proofColumnIndex, 1);
  assert.equal(evidence.persisted, true);
});

test('membaca TIDAK TERBUKTI sebelum marker positif', () => {
  assert.equal(
    readQualificationProofResult({ text: 'Tidak Terbukti', }),
    'TIDAK TERBUKTI'
  );
});

test('menolak status ambigu atau kolom pembuktian yang tidak ada', () => {
  assert.throws(
    () => readQualificationProofResult({ text: 'Terverifikasi fa-times', }),
    /positif dan negatif/
  );
  assert.throws(
    () => buildQualificationProofEvidence({
      headers: [{ text: 'Nama Peserta', },],
      cells: [{ text: 'ANGSAE BARU', },],
    }),
    /ditemukan 0/
  );
});
