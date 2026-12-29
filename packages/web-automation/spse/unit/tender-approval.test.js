import assert from 'node:assert/strict';
import test from 'node:test';
import {
  approvalIsRecorded,
  assertApprovalRoster,
  publishedTenderDetailMatches,
} from '../tender/approval.page.js';

test('rekonsiliasi pengumuman membutuhkan identitas exact dan tahap aktif dari baris status', () => {
  const state = {
    tenderId: 'qa-tender',
    packageName: 'Paket QA'
  };
  const text = 'qa-tender Paket QA Jadwal Pengumuman Pascakualifikasi Pendaftar';
  assert.equal(publishedTenderDetailMatches({
    text,
    currentStage: 'Pengumuman Pascakualifikasi [...]'
  }, state), true);
  assert.equal(publishedTenderDetailMatches({
    text,
    currentStage: 'Draft'
  }, state), false);
  assert.equal(publishedTenderDetailMatches({
    text,
    currentStage: ''
  }, state), false);
  assert.equal(publishedTenderDetailMatches({
    text,
    currentStage: 'Pengumuman Pascakualifikasi'
  }, {
    ...state,
    tenderId: 'paket-lain'
  }), false);
});

test('approval Tender hanya lulus bila ada tanggal persetujuan server', () => {
  assert.equal(approvalIsRecorded('Zelaya Susanti Menunggu'), false);
  assert.equal(approvalIsRecorded('Zelaya Susanti Setuju 14 September 2026'), true);
});

test('roster approval Tender harus tiga nama unik dan sesuai fixture', () => {
  const approvals = [
    {
      memberName: 'Zelaya Susanti',
      approved: true
    },
    {
      memberName: 'Agus Iswahyudi',
      approved: true
    },
    {
      memberName: 'Najwa Yuliarti',
      approved: false
    },
  ];
  assert.deepEqual(
    assertApprovalRoster(approvals, [
      'Zelaya Susanti',
      'Agus Iswahyudi',
      'Najwa Yuliarti',
    ]),
    approvals
  );
  assert.throws(
    () => assertApprovalRoster(approvals.slice(0, 2), []),
    /Tiga baris persetujuan/
  );
});
