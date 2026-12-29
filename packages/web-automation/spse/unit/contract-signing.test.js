import assert from 'node:assert/strict';
import {
  describe,
  test,
} from 'node:test';
import {
  assertFinalContractStatus,
  assertSigningSurfacesAvailable,
  isFinalContractStatus,
  isSemanticSigningAction,
} from '../utils/contract-signing.js';

describe('contract signing', () => {
  test('hanya menerima label kontrol penandatanganan yang semantik', () => {
    for (const label of [
      'Setuju & TTD Digital (Privy)',
      'Tanda Tangan Kontrak',
      'Tandatangani',
      'Lanjut ke Privy',
      'Sign Contract',
      'Apply Digital Signature',
    ]) {
      assert.equal(isSemanticSigningAction(label), true, label);
    }
    for (const label of [
      'Cetak Kontrak',
      'Kirim Undangan Kontrak',
      'Simpan Surat Perjanjian',
      'Penandatanganan Kontrak',
    ]) {
      assert.equal(isSemanticSigningAction(label), false, label);
    }
  });

  test('discovery mewajibkan kontrol aktif bagi PPK dan Penyedia', () => {
    const ppk = {
      actor: 'PPK',
      url: 'https://example.test/contract',
      semanticControls: [{
        label: 'Tanda Tangan',
        disabled: false,
      }],
    };
    const provider = {
      actor: 'Penyedia',
      url: 'https://example.test/package',
      semanticControls: [{
        label: 'Setuju & TTD Digital',
        disabled: true,
      }],
      visibleActionLabels: ['Cetak Undangan'],
    };
    assert.throws(
      () => assertSigningSurfacesAvailable([ppk, provider]),
      (error) => error.name === 'ContractSigningUnavailableError'
        && /Penyedia/.test(error.message)
        && /Setuju & TTD Digital/.test(error.message)
    );
    assert.doesNotThrow(() => assertSigningSurfacesAvailable([
      ppk,
      {
        ...provider,
        semanticControls: [{
          label: 'Setuju & TTD Digital',
          disabled: false,
        }],
      },
    ]));
  });

  test('status final harus berupa status terminal server yang eksplisit', () => {
    for (const label of [
      'SIGNED',
      'SELESAI',
      'SIGNED / SELESAI',
      'Status Kontrak: Selesai',
      'Contract Signed',
      'Paket Sudah Selesai',
      'Kontrak telah ditandatangani',
      'Penandatanganan Kontrak Berhasil',
    ]) {
      assert.equal(isFinalContractStatus(label), true, label);
    }
    for (const label of [
      'Penandatanganan Kontrak',
      'FLOW11_CONTRACT_INVITATION_SENT',
      'Belum selesai',
      'Kontrak belum ditandatangani',
      'Contract not signed',
      'Undangan berhasil terkirim',
    ]) {
      assert.equal(isFinalContractStatus(label), false, label);
    }
  });

  test('validasi final mengembalikan status cocok atau evidence kegagalan', () => {
    assert.deepEqual(assertFinalContractStatus({
      url: 'https://example.test/package',
      statusCandidates: ['Kontrak telah ditandatangani'],
      packageRowText: 'Paket QA',
    }), {
      url: 'https://example.test/package',
      matchedStatus: 'Kontrak telah ditandatangani',
      statusCandidates: ['Kontrak telah ditandatangani', 'Paket QA'],
    });
    assert.throws(
      () => assertFinalContractStatus({
        url: 'https://example.test/package',
        statusCandidates: ['Penandatanganan Kontrak'],
        packageRowText: 'Paket QA Undangan terkirim',
      }),
      (error) => error.name === 'ContractFinalStatusValidationError'
        && /belum tervalidasi/.test(error.message)
    );
  });
});
