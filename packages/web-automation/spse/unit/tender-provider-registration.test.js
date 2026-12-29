import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertTenderRegistrationAllowed,
  assertTenderRegistrationDetails,
  resolveTenderRegistrationUrl,
} from '../tender/provider-registration.page.js';

test('tautan registrasi harus menuju tender persis pada host QA yang dipilih', () => {
  const baseUrl = 'https://pengadaan.eproc.dev/spse/';
  const tenderId = 'tender-qa-1';
  assert.equal(
    resolveTenderRegistrationUrl(`/spse/lelang_baru?q=${tenderId}&daftar=${tenderId}`, baseUrl, tenderId),
    `https://pengadaan.eproc.dev/spse/lelang_baru?q=${tenderId}&daftar=${tenderId}`
  );
  assert.throws(() => resolveTenderRegistrationUrl('/spse/lelang_baru?daftar=another', baseUrl, tenderId), /bukan untuk Tender/);
  assert.throws(() => resolveTenderRegistrationUrl('https://example.test/spse/lelang_baru?daftar=tender-qa-1', baseUrl, tenderId), /bukan untuk Tender/);
  assert.throws(() => resolveTenderRegistrationUrl('/spse/lelang/tender-qa-1', baseUrl, tenderId), /bukan untuk Tender/);
});

test('pakta persetujuan hanya tampil pada modal dengan identitas paket QA yang cocok', () => {
  const state = {
    tenderId: 'tender-qa-1',
    packageName: 'Paket Tender QA',
    rupId: '66517344',
    rupName: 'RUP QA',
  };
  const scenario = { rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG' };
  const modal = [
    state.tenderId,
    state.packageName,
    state.rupId,
    state.rupName,
    scenario.rupWorkUnit,
    'Pakta Integritas',
    'Saya telah membaca dan menyetujui Pakta Integritas di atas',
  ].join(' | ');
  assert.equal(assertTenderRegistrationDetails(modal, state, scenario), true);
  assert.throws(() => assertTenderRegistrationDetails(modal.replace(state.tenderId, 'other'), state, scenario), /tidak cocok/);
});

test('pendaftaran tender mendeteksi blokir tagihan PNBP dan penolakan lain', () => {
  assert.equal(assertTenderRegistrationAllowed('Status Tender Yang Anda Ikuti'), true);
  assert.throws(
    () => assertTenderRegistrationAllowed(
      'Anda Belum Dapat Mengikuti Tender Baru Anda masih memiliki tagihan PNBP yang belum diselesaikan. Jumlah Tagihan : Rp. 3.105.116,00'
    ),
    /diblokir tagihan PNBP/,
  );
  assert.throws(() => assertTenderRegistrationAllowed('Pendaftaran gagal karena daftar hitam'), /tidak berhasil/);
});
