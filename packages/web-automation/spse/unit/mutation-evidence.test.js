import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertExactUiMessage,
  assertPersistedActionLabel,
  assertPersistedText,
  assertSuccessfulMutationResponse,
  buildHttpMutationEvidence,
} from '../utils/mutation-evidence.js';

function response(status, url = 'https://example.test/spse/action') {
  return {
    status: () => status,
    url: () => url,
    request: () => ({ method: () => 'POST', }),
  };
}

test('mutasi hanya menerima response HTTP 2xx atau 3xx', () => {
  assert.equal(assertSuccessfulMutationResponse(response(200), 'Simpan'), 200);
  assert.equal(assertSuccessfulMutationResponse(response(302), 'Simpan'), 302);
  assert.throws(
    () => assertSuccessfulMutationResponse(null, 'Simpan'),
    /tidak menghasilkan respons HTTP/
  );
  assert.throws(
    () => assertSuccessfulMutationResponse(response(500), 'Simpan'),
    /HTTP 500/
  );
});

test('pesan sukses wajib sama persis setelah normalisasi spasi', () => {
  assert.equal(
    assertExactUiMessage(
      'Header\n  Surat Kontrak berhasil disimpan  Footer',
      'Surat Kontrak berhasil disimpan',
      'Simpan kontrak'
    ),
    'Surat Kontrak berhasil disimpan'
  );
  assert.throws(
    () => assertExactUiMessage(
      'Form Surat Perjanjian',
      'Surat Kontrak berhasil disimpan',
      'Simpan kontrak'
    ),
    /belum menampilkan pesan sukses persis/
  );
});

test('nilai dan label persisted tidak menerima kecocokan longgar', () => {
  assert.equal(assertPersistedText('  KONTRAK/001 ', 'KONTRAK/001', 'Nomor'), 'KONTRAK/001');
  assert.throws(
    () => assertPersistedText('KONTRAK/001-A', 'KONTRAK/001', 'Nomor'),
    /belum tersimpan/
  );
  assert.equal(
    assertPersistedActionLabel('Kirim Ulang', /^Kirim Ulang$/i, 'Undangan'),
    'Kirim Ulang'
  );
});

test('evidence response menyimpan status, URL, dan method', () => {
  assert.deepEqual(buildHttpMutationEvidence(response(302)), {
    status: 302,
    url: 'https://example.test/spse/action',
    method: 'POST',
  });
});
