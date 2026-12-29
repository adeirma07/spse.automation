import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTenderStageCompletion } from '../tender/completion.js';
import { nextTenderStage, reconcileTenderFinalizationCheckpoint } from '../tender/resume.js';
import { STAGES } from '../tender/workflow.js';
import { tenderMoney, sppbjRecord } from '../tender/finalization-evidence.js';
import {
  state, observation, finalEvidence, manualContractEvidence
} from './helpers/tender-finalization.fixture.js';

test('hasil sukses lama tidak dapat meluluskan pemenang, SPPBJ atau kontrak', () => {
  for (const stage of ['winner', 'sppbj', 'contract']) {
    const evidence = finalEvidence(stage);
    delete evidence.serverVerification;
    assert.throws(() => assertTenderStageCompletion(stage, evidence, state), /rekonsiliasi/);
    assert.doesNotThrow(() => assertTenderStageCompletion(stage, finalEvidence(stage), state));
  }
});

test('Selesai memerlukan seluruh bukti e-Kontrak dan pengajuan pembayaran server tanpa mengklaim TTE', () => {
  assert.doesNotThrow(() => assertTenderStageCompletion('contract', manualContractEvidence(), state));
  for (const change of [
    value => { value.signed = true; },
    value => { delete value.serverVerification.fho; },
    value => { value.serverVerification.spmk.contractId = 'other'; },
    value => { value.serverVerification.payment.amount = 1900000; },
    value => { value.serverVerification.physical.progress = 0; },
    value => { value.serverVerification.sskk.verifiedAfterReload = false; },
    value => { value.serverVerification.fho.documentSha256 = ''; },
    value => { value.ekontrak.buyer.accepted = false; },
    value => { value.ekontrak.buyer.responseStatus = 500; },
    value => { value.ekontrak.seller.providerName = 'Peserta Lain'; },
  ]) {
    const evidence = manualContractEvidence();
    change(evidence);
    assert.throws(() => assertTenderStageCompletion('contract', evidence, state), /belum selesai/);
  }
});

test('bukti server harus cocok dengan host, Tender, record dan hasil yang dinyatakan', () => {
  for (const change of [
    value => { value.serverVerification.record.url = 'https://other.test/spse/sppbj/sppbjppk?lelangId=qa-tender'; },
    value => { value.serverVerification.record.url = 'https://qa.example.test/spse/sppbj/sppbjppk?lelangId=other'; },
    value => { value.serverVerification.record.verifiedAfterReload = false; },
    value => { value.serverVerification.record.responseStatus = 500; },
    value => { value.serverVerification.record.id = 'other'; },
    value => { value.serverVerification.record.provider = 'Other'; },
    value => { value.serverVerification.record.value = 1900000; },
    value => { value.serverVerification.record.contractNumber = 'Other'; },
    value => { value.serverVerification.record.status = 'Belum selesai'; },
    value => { delete value.serverVerification.detail; },
    value => { value.serverVerification.detail.id = 'other'; },
    value => { value.serverVerification.detail.contractNumber = 'OTHER/KTR'; },
    value => { value.serverVerification.detail.value = 1900000; },
    value => { value.tenderId = 'other'; },
  ]) {
    const evidence = finalEvidence('contract');
    change(evidence);
    assert.throws(() => assertTenderStageCompletion('contract', evidence, state), /belum selesai/);
  }
});

test('pemenang memerlukan tiga persetujuan unik, BAHP dan publikasi setelah reload', () => {
  for (const change of [
    value => { value.serverVerification.determination.approvals[2].approved = false; },
    value => { value.serverVerification.determination.approvals[2].memberName = 'Pokja A'; },
    value => { value.serverVerification.publication.documentStatus = 500; },
    value => { value.serverVerification.publication.winnerId = 'other'; },
    value => { value.serverVerification.publication.url = 'https://qa.example.test/spse/lelang/other'; },
  ]) {
    const evidence = finalEvidence('winner');
    change(evidence);
    assert.throws(() => assertTenderStageCompletion('winner', evidence, state), /belum selesai/);
  }
});

test('kontrak dan SPPBJ tetap terikat pada checkpoint sebelumnya', () => {
  const expected = {
    ...state,
    evidence: {
      winner: finalEvidence('winner'),
      sppbj: finalEvidence('sppbj')
    }
  };
  const changedWinner = structuredClone(expected);
  changedWinner.evidence.winner.winnerName = 'Pemenang Lain';
  assert.throws(() => assertTenderStageCompletion('sppbj', finalEvidence('sppbj'), changedWinner), /checkpoint pemenang/);
  const changedSppbj = structuredClone(expected);
  changedSppbj.evidence.sppbj.sppbjId = 'other-id';
  assert.throws(() => assertTenderStageCompletion('contract', finalEvidence('contract'), changedSppbj), /checkpoint SPPBJ/);
});

function completedState() {
  const completed = STAGES.map(stage => stage.id);
  const evidence = Object.fromEntries(completed.map(id => [id, { verifiedAt: '2026-10-29T00:00:00Z' }]));
  for (const id of ['offer1', 'offer2', 'offer3']) evidence[id] = {
    statusAfter: 'SUBMITTED',
    submission: {
      status: 'SUBMITTED',
      submissionId: 'qa'
    },
    verifiedAfterReload: true,
  };
  evidence.opening = { openOfferResponse: { items: [{}] } };
  evidence.evaluation = {
    participants: [{}],
    results: [{
      persisted: true,
      sections: ['qualification', 'administration', 'technical', 'price'].map(key => ({
        key,
        available: true,
        requirementCount: 1,
        persistedUncheckedCount: 0,
        alreadyPersisted: true,
        persisted: true,
        passedSelection: true,
      }))
    }]
  };
  evidence.qualification = {
    participants: [{}],
    proofTabEvidence: {
      persisted: true,
      results: [{
        invitation: { persisted: true },
        verification: { persisted: true },
        checklist: { persisted: true },
        proof: { persisted: true },
      }]
    }
  };
  evidence.objection = {
    objectionPeriodConcluded: true,
    pendingObjections: 0,
    objectionsVerifiedAfterReload: true,
  };
  return {
    ...state,
    packageType: 'Tender',
    completed,
    evidence,
    inFlight: 'contract',
    lastFailure: { stage: 'contract' }
  };
}

test('rekonsiliasi tidak menghapus bukti lama dan menghentikan tahap sesudah pemenang yang belum ada', () => {
  const before = completedState();
  const result = reconcileTenderFinalizationCheckpoint(before, 'winner', { observation: observation('/spse/lelang/qa-tender', { text: 'Tender QA Pengumuman Pemenang Belum Ada Pemenang' }), });
  assert.equal(result.completed.length, 18);
  assert.equal(before.completed.length, 22);
  assert.equal(nextTenderStage(result).stage.id, 'winner');
  assert.deepEqual(result.evidence.offer1, before.evidence.offer1);
  assert.equal(result.invalidatedCheckpoints[0].evidence.contract.verifiedAt, '2026-10-29T00:00:00Z');
  assert.equal(result.inFlight, undefined);
});

test('rekonsiliasi menolak paket lain, halaman error dan skip ke kontrak', () => {
  const before = completedState();
  assert.throws(() => reconcileTenderFinalizationCheckpoint(before, 'contract', {}), /melewati/);
  assert.throws(() => reconcileTenderFinalizationCheckpoint(before, 'winner', { observation: observation('/spse/lelang/other', { text: 'Tender QA Belum Ada Pemenang' }), }), /exact/);
  assert.throws(() => reconcileTenderFinalizationCheckpoint(before, 'winner', { observation: observation('/spse/lelang/qa-tender', { text: 'Server error' }), }), /exact/);
});

test('nilai rupiah server menolak singkatan dan angka kosong', () => {
  assert.equal(tenderMoney('Rp 1.850.000,00'), 1850000);
  for (const value of ['', '-', 'Rp 1,85 juta', '1.850.00', '0']) assert.throws(() => tenderMoney(value));
});

test('daftar e-Kontrak yang belum selesai dimuat tidak dianggap kosong', () => {
  const snapshot = observation('/spse/sppbj/sppbjppk?lelangId=qa-tender', {
    tables: [{
      headers: ['Nomor SPPBJ'],
      rows: []
    }],
  });
  assert.throws(() => sppbjRecord(snapshot, { number: 'QA/SPPBJ/01' }), /belum membuktikan/);
  snapshot.tables[0].rows = [{
    text: 'Tidak ditemukan data yang sesuai',
    cells: []
  }];
  assert.equal(sppbjRecord(snapshot, { number: 'QA/SPPBJ/01' }), null);
});

test('Selesai menerima bukti SPP (/spse/spk/editpesanan) untuk Pengadaan Barang selain SPMK', () => {
  const sppEvidence = manualContractEvidence();
  sppEvidence.serverVerification.spmk.url = 'https://qa.example.test/spse/spk/editpesanan?sppbjId=qa-sppbj&kontrakId=qa-contract&pesananId=qa-spp';
  sppEvidence.serverVerification.spmk.number = 'QA/SPP/01';
  assert.doesNotThrow(() => assertTenderStageCompletion('contract', sppEvidence, state));
});

test('Selesai memvalidasi bukti pembayaran PNBP penyedia pada /history-pnbp', () => {
  const withPnbp = manualContractEvidence();
  withPnbp.ekontrak.pnbp = {
    url: 'https://seller.eproc.dev/history-pnbp',
    contractId: 'qa-contract',
    sppbjId: 'qa-sppbj',
    actor: 'provider2',
    providerName: 'Peserta B',
    pnbpAmountText: 'Rp 0',
    paymentStatus: 'Sudah Dibayar Pembayaran Non-Integrasi',
    settlementStatus: 'SETTLED',
    persisted: true,
    verifiedAfterReload: true,
  };
  assert.doesNotThrow(() => assertTenderStageCompletion('contract', withPnbp, state));

  for (const mutate of [
    v => { v.ekontrak.pnbp.paymentStatus = 'Belum Bayar'; },
    v => { v.ekontrak.pnbp.settlementStatus = 'UNPAID'; },
    v => { v.ekontrak.pnbp.contractId = 'other-contract'; },
    v => { v.ekontrak.pnbp.providerName = 'Peserta Lain'; },
    v => { v.ekontrak.pnbp.verifiedAfterReload = false; },
  ]) {
    const broken = structuredClone(withPnbp);
    mutate(broken);
    assert.throws(() => assertTenderStageCompletion('contract', broken, state), /PNBP/);
  }
});
