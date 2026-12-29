import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow4Data, flow4Data } from '../fixtures/data/flow4.data.js';

test('Flow 4 menggunakan sesi 25 dan tahap pertama paket secara default', () => {
  const data = createFlow4Data({}, {});

  assert.deepEqual(data, {
    sessionNumber: 25,
    stageName: 'Pemberian Penjelasan',
  });
  assert.deepEqual(flow4Data, createFlow4Data());
});

test('Flow 4 membaca nomor sesi dan tahap dari environment', () => {
  const data = createFlow4Data({}, {
    SPSE_FLOW4_SESSION_NUMBER: '43',
    SPSE_FLOW4_STAGE_NAME: '  Upload   Dokumen Penawaran  ',
  });

  assert.equal(data.sessionNumber, 43);
  assert.equal(data.stageName, 'Upload Dokumen Penawaran');
});

test('Flow 4 mengabaikan ID sesi kosong dari runner dan memakai sesi privat', () => {
  const data = createFlow4Data({}, {
    SPSE_TRAINING_SESSION_ID: '',
    SPSE_FLOW4_SESSION_NUMBER: '31',
  });

  assert.equal(data.sessionNumber, 31);
});

test('Override eksplisit Flow 4 memiliki prioritas tertinggi', () => {
  const data = createFlow4Data({
    sessionNumber: 26,
    stageName: 'Pemberian Penjelasan',
  }, {
    SPSE_FLOW4_SESSION_NUMBER: '43',
    SPSE_FLOW4_STAGE_NAME: 'Upload Dokumen Penawaran',
  });

  assert.equal(data.sessionNumber, 26);
  assert.equal(data.stageName, 'Pemberian Penjelasan');
});

test('Flow 4 menolak konfigurasi sesi dan tahap yang tidak valid', () => {
  assert.throws(
    () => createFlow4Data({ sessionNumber: 0 }, {}),
    /sessionNumber Flow 4/
  );
  assert.throws(
    () => createFlow4Data({ stageName: '   ' }, {}),
    /stageName Flow 4/
  );
  assert.throws(
    () => createFlow4Data({ unknown: true }, {}),
    /Override Flow 4 tidak dikenali/
  );
});
