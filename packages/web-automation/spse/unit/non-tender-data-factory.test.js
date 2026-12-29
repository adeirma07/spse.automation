import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createHealthGoodsDirectAppointmentData,
  createNonTenderTestData,
} from '../fixtures/data/non-tender.data.js';

test('factory Flow 1 canonical membentuk skenario barang Rp10 miliar', () => {
  const data = createHealthGoodsDirectAppointmentData({ runId: '123', });

  assert.equal(data.selection.satkerQuery, 'DINAS KESEHATAN');
  assert.equal(data.selection.metodeLabel, 'Penunjukan Langsung');
  assert.equal(data.selection.jenisPengadaanLabel, 'Pengadaan Barang');
  assert.equal(data.selection.minimumPagu, 10_000_000_000);
  assert.equal(data.package.kbkiItems[0].harga, 10_000_000_000);
  assert.equal(data.package.requiresKbki, true);
  assert.equal(data.package.createName({
    metodeLabel: 'Penunjukan Langsung',
    nama: 'Paket QA',
  }), '[REZA] 123');
});

test('factory Flow 1 mempertahankan index RUP 1-based dan boolean KBKI', () => {
  const data = createNonTenderTestData({
    rupIndex: 2,
    requiresKbki: false,
  });
  assert.equal(data.selection.rupIndex, 2);
  assert.equal(data.package.requiresKbki, false);

  assert.throws(() => createNonTenderTestData({ rupIndex: 0, }), /rupIndex/);
  assert.throws(() => createNonTenderTestData({ requiresKbki: 'yes', }),
    /requiresKbki/);
});

test('factory tidak memaksa KBKI pada Pengadaan Barang biasa', () => {
  const goods = createNonTenderTestData({ jenisPengadaanLabel: 'Pengadaan Barang', });
  const construction = createNonTenderTestData({ jenisPengadaanLabel: 'Pekerjaan Konstruksi', });

  assert.equal(goods.package.requiresKbki, false);
  assert.equal(construction.package.requiresKbki, true);
});

test('factory Flow 1 menghormati SPSE_RUP_ID dan SPSE_HPS_VALUE tanpa SPSE_ENV_FILE', () => {
  const keys = [
    'ENV',
    'SPSE_ENV_FILE',
    'SPSE_RUP_ID',
    'SPSE_HPS_VALUE',
    'SPSE_RUP_SATKER',
    'SPSE_JENIS_PENGADAAN',
    'SPSE_MINIMUM_PAGU',
  ];
  const prev = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    delete process.env.ENV;
    delete process.env.SPSE_ENV_FILE;
    delete process.env.SPSE_MINIMUM_PAGU;
    process.env.SPSE_RUP_ID = '50391077';
    process.env.SPSE_HPS_VALUE = '300000000';
    process.env.SPSE_RUP_SATKER = 'DINAS BINA MARGA';
    process.env.SPSE_JENIS_PENGADAAN = 'Pekerjaan Konstruksi';

    const data = createHealthGoodsDirectAppointmentData({ runId: '456' });
    assert.equal(data.selection.rupId, '50391077');
    assert.equal(data.selection.satkerQuery, 'DINAS BINA MARGA');
    assert.equal(data.selection.jenisPengadaanLabel, 'Pekerjaan Konstruksi');
    assert.equal(data.selection.minimumPagu, 0);
    assert.equal(data.package.kbkiItems[0].harga, 300_000_000);
  } finally {
    for (const key of keys) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
});

test('factory Flow 1 menolak HPS kosong, string, atau non-positif', () => {
  assert.throws(() => createNonTenderTestData({ kbkiItems: [], }),
    /minimal satu item/);
  assert.throws(() => createNonTenderTestData({
    kbkiItems: [{
      jenisBarang: 'Barang',
      satuan: 'paket',
      harga: '10000000',
      keterangan: 'HPS',
      query: 'b',
      selectText: 'Barang',
    }],
  }), /harga wajib berupa number positif/);
  assert.throws(() => createNonTenderTestData({
    kbkiItems: [{
      jenisBarang: 'Barang',
      satuan: 'paket',
      harga: 0,
      keterangan: 'HPS',
      query: 'b',
      selectText: 'Barang',
    }],
  }), /harga wajib berupa number positif/);
});
