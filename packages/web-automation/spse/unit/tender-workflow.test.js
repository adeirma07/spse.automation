import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STAGES, accountFor, assertCheckpoint, validateRecipe, stageById
} from '../tender/workflow.js';

test('Tender memakai akun yang diminta dan password penyedia terpisah', () => {
  assert.equal(accountFor('ppk', { SPSE_TENDER_PASSWORD: 'local-secret' }).username, 'spseppkmultisingle@mailnesia.com');
  assert.throws(() => accountFor('provider', { SPSE_TENDER_PASSWORD: 'staff-secret' }), /Kredensial/);
  assert.equal(accountFor('provider', { SPSE_TENDER_PROVIDER_PASSWORD: 'provider-secret' }).username, 'akunpengadaan17@mailnesia.com');
  assert.equal(new Set(['pokja1', 'pokja2', 'pokja3'].map(actor => accountFor(actor, { SPSE_TENDER_PASSWORD: 'x' }).username)).size, 3);
});

test('Urutan Tender menolak skip, replay, manifest lain, dan mutasi ambigu', () => {
  const state = {
    packageType: 'Tender',
    packageId: '123',
    packageName: 'QA',
    completed: ['ppk']
  };
  assert.doesNotThrow(() => assertCheckpoint(state, stageById('assignment')));
  assert.throws(() => assertCheckpoint(state, stageById('announcement')), /Urutan/);
  assert.throws(() => assertCheckpoint(state, stageById('ppk')), /Urutan/);
  assert.throws(() => assertCheckpoint({
    ...state,
    packageType: 'Non-Tender'
  }, stageById('assignment')), /bukan Tender/);
  assert.throws(() => assertCheckpoint({
    ...state,
    inFlight: 'assignment'
  }, stageById('assignment')), /Rekonsiliasi/);
  assert.throws(() => stageById('unknown'), /tidak dikenal/);
});

test('Tahap penjelasan memakai batas jadwal exact dan melompati tengah malam dengan benar', async () => {
  const { addMinutesToTenderDateTime } = await import('../tender/clarification.page.js');
  assert.equal(addMinutesToTenderDateTime('30-10-2026 10:00', 5), '30-10-2026 10:05');
  assert.equal(addMinutesToTenderDateTime('31-10-2026 23:58', 5), '01-11-2026 00:03');
  assert.throws(() => addMinutesToTenderDateTime('31-02-2026 10:00', 5), /tidak valid/);
  assert.throws(() => addMinutesToTenderDateTime('30-10-2026 10:00', 1.5), /menit bulat/);
});

test('Kontrak hanya tersedia setelah seluruh tahap sebelumnya selesai', () => {
  const completed = STAGES.slice(0, -1).map(stage => stage.id);
  const state = {
    packageType: 'Tender',
    packageId: '123',
    packageName: 'QA',
    completed
  };
  assert.doesNotThrow(() => assertCheckpoint(state, stageById('contract')));
  assert.throws(() => assertCheckpoint({
    ...state,
    completed: completed.filter(id => id !== 'approval2')
  }, stageById('contract')), /Urutan/);
});

test('Resep tidak boleh melewati bukti server atau mengupload berkas yang hilang', () => {
  const recipe = {
    entry: '/spse/',
    identity: '#main',
    before: [{
      action: 'visible',
      selector: '#main'
    }],
    actions: [],
    after: [{
      action: 'text',
      selector: '#status',
      value: 'Tersimpan'
    }]
  };
  assert.doesNotThrow(() => validateRecipe(recipe));
  assert.throws(() => validateRecipe({
    ...recipe,
    after: []
  }), /wajib/);
  assert.throws(() => validateRecipe({
    ...recipe,
    before: [{
      action: 'click',
      selector: '#submit'
    }]
  }), /hanya boleh/);
  assert.throws(() => validateRecipe({
    ...recipe,
    actions: [{
      action: 'upload',
      selector: '#file',
      value: '/missing/tender.pdf'
    }]
  }), /belum tersedia/);
});

test('Resume menunggu dua jam, memilih tahap belum selesai, dan menghentikan mutasi ambigu', async () => {
  const { nextTenderStage } = await import('../tender/resume.js');
  const state = {
    packageType: 'Tender',
    completed: [],
    evidence: {},
    retryAt: new Date(7200000).toISOString()
  };
  assert.equal(nextTenderStage(state, 1).status, 'WAIT');
  assert.equal(nextTenderStage(state, 7200000).stage.id, 'ppk');
  assert.equal(nextTenderStage({
    ...state,
    inFlight: 'ppk'
  }, 7200000).status, 'RECONCILE');
  assert.throws(() => nextTenderStage({
    ...state,
    completed: ['assignment']
  }), /Urutan/);
});

test('Fixture Tender dapat dikonfigurasi tanpa mengubah fixture lama atau instance lain', async () => {
  const { createTenderWorkflowData } = await import('../fixtures/data/tender-workflow.data.js');
  const cirebon = createTenderWorkflowData({ SPSE_TENDER_SCENARIO: 'cirebon-dishub' });
  assert.equal(cirebon.packageName, null);
  assert.equal(
    cirebon.packageData.package.createName({ nama: cirebon.rupName }),
    '[QA][REZA][Tender] Revitalisasi Gapura Batas Kota (Tuparev)'
  );
  assert.doesNotMatch(String(cirebon.packageName || ''), /automation|codex/i);
  const data = createTenderWorkflowData({
    SPSE_TENDER_YEAR: '2027',
    SPSE_TENDER_RUP_INDEX: '2'
  });
  assert.equal(data.packageData.selection.tahun, '2027');
  assert.equal(data.packageData.selection.rupIndex, 2);
  assert.equal(data.pokjaTeam, 'Cirebon Pokja Trial');
  data.documents.contract = 'changed';
  assert.equal(createTenderWorkflowData({}).documents.contract, null);
  assert.throws(() => createTenderWorkflowData({
    SPSE_TENDER_SCENARIO: 'cirebon-dishub',
    SPSE_TENDER_PACKAGE_NAME: '[QA Codex] paket baru'
  }), /tidak boleh memuat Codex/);
  assert.throws(() => createTenderWorkflowData({ SPSE_TENDER_RUP_INDEX: '0' }), /RUP index/);
});

test('Lock mencegah dua runner mengubah paket yang sama', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { acquireTenderLock } = await import('../tender/resume.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tender-lock-test-'));
  try {
    const manifest = path.join(dir, 'manifest.json');
    const release = acquireTenderLock(manifest);
    assert.throws(() => acquireTenderLock(manifest), /Run Tender lain/);
    release();
    const releaseAgain = acquireTenderLock(manifest);
    releaseAgain();
  } finally {
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});

test('Fallback hanya untuk gangguan gateway, bukan kegagalan akses', async () => {
  const { shouldFallback } = await import('../tender/package-route.js');
  for (const status of [502, 503, 504]) assert.equal(shouldFallback(status), true);
  for (const status of [200, 401, 403, 404, 429]) assert.equal(shouldFallback(status), false);
});

test('PPK Tender membaca dokumen konfigurasi dan mengisolasi HPS antar run', async () => {
  const { createTenderWorkflowData } = await import('../fixtures/data/tender-workflow.data.js');
  const data = createTenderWorkflowData({
    SPSE_TENDER_PREPARATION_DOCUMENT: '/tmp/tender-kak.pdf',
    SPSE_TENDER_NOTA_DINAS_DOCUMENT: '/tmp/tender-nota.pdf',
  });
  assert.equal(data.packageData.documents.preparation, '/tmp/tender-kak.pdf');
  assert.equal(data.packageData.documents.notaDinasPpk, '/tmp/tender-nota.pdf');
  data.packageData.package.kbkiItems[0].harga = '123';
  assert.equal(createTenderWorkflowData({}).packageData.package.kbkiItems[0].harga, '1000000');
});

test('Satker login terpisah dari RUP konstruksi yang dipilih pengguna', async () => {
  const { createTenderWorkflowData } = await import('../fixtures/data/tender-workflow.data.js');
  const data = createTenderWorkflowData({});
  assert.equal(data.workUnit, 'DINAS PERHUBUNGAN');
  assert.equal(data.packageData.selection.satkerQuery, 'DINAS LINGKUNGAN HIDUP');
  assert.equal(data.packageData.selection.rupId, '66962973');
  assert.equal(data.packageData.selection.rupName, 'Pembangunan Sistem Pengendalian dan Penyaluran Lindi');
  assert.equal(data.packageData.selection.jenisPengadaanLabel, 'Pekerjaan Konstruksi');
});
