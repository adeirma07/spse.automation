import assert from 'node:assert/strict';
import test from 'node:test';
import { preserveTenderActorLanding } from '../tender/session.js';
import { assertTenderActiveProfile } from '../tender/scenario-context.js';

test('sesi UI baru mempertahankan landing aktor terautentikasi pada host paket', () => {
  const login = 'https://pengadaan.eproc.dev/spse/login';
  assert.equal(preserveTenderActorLanding('https://pengadaan.eproc.dev/spse/paket', login, 'new'), true);
  assert.equal(preserveTenderActorLanding('https://pengadaan.eproc.dev/spse/home', login, 'new'), true);
  for (const url of ['https://account.eproc.dev/redirect', 'https://pengadaan-stg-2.eproc.dev/spse/paket', 'https://pengadaan.eproc.dev/spse/login']) {
    assert.equal(preserveTenderActorLanding(url, login, 'new'), false);
  }
  assert.equal(preserveTenderActorLanding('https://pengadaan.eproc.dev/spse/paket', login, 'legacy'), false);
});

test('sesi Pokja menolak role, nama, atau satker yang berbeda', () => {
  const scenario = {
    workUnit: 'DINAS PERHUBUNGAN',
    pokjaMembers: ['Zelaya Susanti', 'Agus Iswahyudi', 'Najwa Yuliarti']
  };
  assert.equal(assertTenderActiveProfile('Zelaya Susanti Anggota Pokja Pemilihan - DINAS PERHUBUNGAN', 'pokja1', scenario), true);
  for (const text of ['Zelaya Susanti Anggota Pokja Pemilihan - KEDUTAAN BESAR RI DI SEOUL',
    'Agus Iswahyudi Anggota Pokja Pemilihan - DINAS PERHUBUNGAN', 'Zelaya Susanti PPK - DINAS PERHUBUNGAN']) {
    assert.throws(() => assertTenderActiveProfile(text, 'pokja1', scenario), /Persona pokja1 tidak cocok/);
  }
});
