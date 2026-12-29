import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { extractQualificationStatusText, ProviderOfferPage } from '../pom/paket/provider-offer.page.js';

const offerPage = new ProviderOfferPage({});

test('bukti upload wajib sama dengan isi file yang diunduh dari server', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-upload-'));
  const filePath = path.join(directory, 'offer.pdf');
  const contents = Buffer.from('fixture penawaran');
  fs.writeFileSync(filePath, contents);
  const verifier = new ProviderOfferPage({});

  try {
    verifier.downloadEvidence = async () => ({
      fileName: 'offer.pdf',
      size: contents.length,
      sha256: verifier.hashFile(filePath),
      url: '/download/offer.pdf',
    });
    const evidence = await verifier.verifyUploadedFile(
      {},
      filePath,
      'Dokumen Teknis'
    );
    assert.equal(evidence.downloadVerified, true);

    verifier.downloadEvidence = async () => ({
      fileName: 'offer.pdf',
      size: contents.length,
      sha256: 'hash-file-lain',
      url: '/download/offer.pdf',
    });
    await assert.rejects(
      verifier.verifyUploadedFile({}, filePath, 'Dokumen Teknis'),
      /tidak sama dengan fixture lokal/
    );
  } finally {
    fs.rmSync(directory, {
      recursive: true,
      force: true,
    });
  }
});

test('known download defect never claims remote hash or verified bytes', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-known-download-'));
  const filePath = path.join(directory, 'offer.pdf');
  fs.writeFileSync(filePath, 'local fixture');
  const verifier = new ProviderOfferPage({});
  verifier.downloadEvidence = async () => ({
    status: 'BLOCKED_HTTP_500',
    size: null,
    sha256: null,
    httpStatus: 500,
    downloadVerified: false,
  });
  try {
    const evidence = await verifier.verifyUploadedFile({}, filePath, 'Teknis');
    assert.equal(evidence.downloadVerified, false);
    assert.equal(evidence.sha256, null);
    assert.equal(evidence.size, null);
    assert.equal(evidence.localFileSha256, verifier.hashFile(filePath));
    assert.equal(evidence.localFileSize, fs.statSync(filePath).size);
  } finally {
    fs.rmSync(directory, {
      recursive: true,
      force: true
    });
  }
});

test('status Kualifikasi membedakan belum dan sudah dikirim', () => {
  assert.equal(offerPage.hasQualificationBeenSent(
    'Dokumen Kualifikasi Status: Belum dikirim'
  ), false);
  assert.equal(offerPage.hasQualificationBeenSent(
    'Dokumen Kualifikasi Status: Sudah dikirim Lihat Data Ubah Data'
  ), true);
  assert.throws(() => offerPage.hasQualificationBeenSent(
    'Dokumen Kualifikasi Status: Diproses'
  ), /tidak dikenali/);
});

test('status Kualifikasi dibaca dari card Tender UI baru', () => {
  const status = extractQualificationStatusText(
    'Informasi Tender Paket QA Kualifikasi Data Kualifikasi '
    + 'Persyaratan Kualifikasi Status: Belum dikirim, '
    + 'Jadwal Pengiriman: 2 November 2026 09:00 WIB s.d. 5 November 2026 16:00 WIB '
    + 'Kirim Data'
  );
  assert.equal(offerPage.hasQualificationBeenSent(status), false);
  assert.throws(() => extractQualificationStatusText('Informasi Tender tanpa status'), /tidak ditemukan/);
});

test('status Surat Penawaran membedakan belum dan sudah kirim', () => {
  assert.equal(offerPage.hasOfferLetterBeenSent(
    'Surat Penawaran : Belum Kirim'
  ), false);
  assert.equal(offerPage.hasOfferLetterBeenSent(
    'Surat Penawaran : Sudah Kirim'
  ), true);
  assert.throws(() => offerPage.hasOfferLetterBeenSent(
    'Surat Penawaran : Status Aneh'
  ), /tidak dikenali/);
});

test('status Dokumen Teknis membedakan belum dan sudah kirim', () => {
  assert.equal(offerPage.hasTechnicalOfferBeenSent(
    'Dokumen Teknis : Belum Kirim'
  ), false);
  assert.equal(offerPage.hasTechnicalOfferBeenSent(
    'Dokumen Teknis : Terkirim'
  ), true);
});

test('batas judul server hanya dapat melewati requirement teknis opsional', () => {
  const response = { error: 'Dokumen Teknis Gagal di simpan: Judul dokumen maksimal 80 karakter.', };
  assert.equal(offerPage.isOptionalTechnicalTitleLimitError(
    'Layanan purnajual (apabila dipersyaratkan)',
    response
  ), true);
  assert.equal(offerPage.isOptionalTechnicalTitleLimitError(
    'Spesifikasi teknis wajib',
    response
  ), false);
  assert.equal(offerPage.isOptionalTechnicalTitleLimitError(
    'Layanan purnajual (apabila dipersyaratkan)',
    { error: 'File tidak valid', }
  ), false);
});

test('status Dokumen Harga juga memvalidasi total penawaran', () => {
  assert.equal(offerPage.hasPriceOfferBeenSent(
    'Dokumen Harga : Belum Kirim',
    9_990_000_000
  ), false);
  assert.equal(offerPage.hasPriceOfferBeenSent(
    'Dokumen Harga : Sudah Kirim Total Penawaran : Rp. 9.990.000.000,00',
    9_990_000_000
  ), true);
  assert.throws(() => offerPage.hasPriceOfferBeenSent(
    'Dokumen Harga : Sudah Kirim Total Penawaran : Rp. 9.000.000.000,00',
    9_990_000_000
  ), /Total Penawaran tidak sesuai/);
});

test('status harga compares two-decimal currency without hiding a cent mismatch', () => {
  const status = 'Dokumen Harga : Sudah Kirim Total Penawaran : Rp. 8.000.000.000,00';
  assert.equal(offerPage.hasPriceOfferBeenSent(status, 7207207207.21 * 1.11), true);
  assert.throws(() => offerPage.hasPriceOfferBeenSent(status, 8000000000.01), /Total Penawaran tidak sesuai/);
  assert.throws(() => offerPage.hasPriceOfferBeenSent(status, Number.NaN), /Total Penawaran tidak sesuai/);
});
