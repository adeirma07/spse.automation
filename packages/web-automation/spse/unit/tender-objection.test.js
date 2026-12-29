import assert from 'node:assert/strict';
import test from 'node:test';
import { hasExplicitEmptyTenderObjections } from '../tender/objection.page.js';
import { assertTenderStageCompletion } from '../tender/completion.js';

test('keberadaan judul Masa Sanggah tidak membuktikan jumlah sanggahan nol', () => {
  for (const text of ['', 'Masa Sanggah', 'Sanggah', 'Ada 1 sanggahan', 'Tidak ada penawaran']) {
    assert.equal(hasExplicitEmptyTenderObjections(text), false);
  }
  for (const text of ['Tidak ada sanggahan', 'Tidak ada data pada tabel ini', 'Tidak ditemukan data yang sesuai', 'Jumlah sanggahan: 0']) {
    assert.equal(hasExplicitEmptyTenderObjections(text), true);
  }
});

test('masa sanggah selesai harus menyertakan verifikasi daftar sanggahan setelah reload', () => {
  const evidence = {
    objectionPeriodConcluded: true,
    pendingObjections: 0
  };
  assert.throws(() => assertTenderStageCompletion('objection', evidence), /belum selesai/);
  assert.doesNotThrow(() => assertTenderStageCompletion('objection', {
    ...evidence,
    objectionsVerifiedAfterReload: true
  }));
});
