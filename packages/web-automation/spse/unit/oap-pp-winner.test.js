import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveFlow10Winner } from '../utils/flow10-integrity.js';

function ppWinner() {
  return {
    assignedRole: 'Pejabat Pengadaan',
    selectionOfficerType: 'PP',
    assignedOfficer: 'PP DKI',
    acceptedByProvider: 'ARMUDI',
    flow7Provider: 'ARMUDI',
    flow8Provider: 'ARMUDI',
    flow9Provider: 'ARMUDI',
    ppApproval: { verifiedFromServerPage: true },
    flow9Evidence: {
      persisted: {
        persisted: true,
        winnerCandidateSelected: true,
        allApprovalsApproved: true,
        approvedCount: 1,
        approvals: [{
          memberName: 'PP DKI',
          approved: true,
          rejected: false
        }]
      }
    },
  };
}

test('SPPBJ jalur PP menerima satu persetujuan server dari PP yang ditugaskan', () => {
  assert.equal(resolveFlow10Winner(ppWinner()), 'ARMUDI');
});

test('satu persetujuan PP tidak dapat dipakai sebagai tiga persetujuan jalur Pokja', () => {
  const manifest = ppWinner();
  manifest.assignedRole = 'Kepala UKPBJ';
  assert.throws(() => resolveFlow10Winner(manifest), /terminal Flow 9/);
});

test('SPPBJ PP menolak identitas salah, penolakan, dan persetujuan yang belum diverifikasi', () => {
  for (const mutate of [
    m => { m.flow9Evidence.persisted.approvals[0].memberName = 'PP lain'; },
    m => { m.flow9Evidence.persisted.approvals[0].rejected = true; },
    m => { m.ppApproval.verifiedFromServerPage = false; },
  ]) {
    const manifest = ppWinner();
    mutate(manifest);
    assert.throws(() => resolveFlow10Winner(manifest), /tunggal PP/);
  }
});

test('penetapan PP langsung memerlukan bukti POST paket yang sama dan pengumuman resmi', () => {
  const manifest = ppWinner();
  manifest.procurementPackageId = 'PACKAGE-PP';
  manifest.assignedWorkUnit = 'SATKER DKI';
  manifest.flow9Evidence.persisted = {
    persisted: true,
    winnerCandidateSelected: true,
    approvals: [],
    approvedCount: 0,
    approvalMode: 'PP_DIRECT_DETERMINATION',
    performedBy: 'PP DKI',
    performedWorkUnit: 'SATKER DKI',
    winnerAnnouncement: { published: true },
    directSubmission: {
      method: 'POST',
      status: 302,
      url: 'https://pengadaan.eproc.dev/spse/evaluasinontender/PACKAGE-PP/submit_penetapan'
    },
  };
  assert.equal(resolveFlow10Winner(manifest), 'ARMUDI');
  for (const mutate of [
    m => { m.flow9Evidence.persisted.winnerAnnouncement.published = false; },
    m => { m.flow9Evidence.persisted.directSubmission.status = 500; },
    m => { m.flow9Evidence.persisted.directSubmission.url = 'https://pengadaan.eproc.dev/spse/evaluasinontender/OTHER/submit_penetapan'; },
    m => { m.flow9Evidence.persisted.performedWorkUnit = 'SATKER LAIN'; },
  ]) {
    const changed = structuredClone(manifest);
    mutate(changed);
    assert.throws(() => resolveFlow10Winner(changed), /penetapan langsung PP/);
  }
});
