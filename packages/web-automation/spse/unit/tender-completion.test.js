import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTenderStageCompletion, isFinalTenderOfferStatus } from '../tender/completion.js';
import { nextTenderStage } from '../tender/resume.js';
import { STAGES } from '../tender/workflow.js';
import { finalEvidence } from './helpers/tender-finalization.fixture.js';

test('penawaran menunggu tanda tangan dan tombol lihat penawaran bukan bukti pengiriman final', () => {
  for (const text of ['WAITING_ESIGN', 'NOT_SUBMITTED', 'Status penawaran : Menunggu Tanda Tangan',
    'Status penawaran : Siap Ditandatangani', 'Lihat Penawaran', 'Status penawaran : Belum Dikirim']) {
    assert.equal(isFinalTenderOfferStatus(text), false, text);
  }
  for (const text of ['SUBMITTED', 'SIGNED', 'Status penawaran : Sudah Dikirim', 'Sudah dikirim pada : 29 Oktober 2026']) {
    assert.equal(isFinalTenderOfferStatus(text), true, text);
  }
});

test('bukti run lama tidak boleh menyelesaikan tahap ketika aksi bisnisnya gagal atau kosong', () => {
  const incomplete = {
    offer1: {
      status: 'WAITING_ESIGN',
      verifiedAfterReload: true
    },
    offer2: {
      status: 'NOT_SUBMITTED',
      verifiedAfterReload: true
    },
    opening: {
      openOfferResponse: { items: [] },
      verifiedAfterReload: true
    },
    evaluation: {
      participants: [{ name: 'Peserta QA' }],
      verifiedAfterReload: true
    },
    qualification: {
      proofTabEvidence: {
        proofTabVisible: true,
        formVisible: false
      },
      verifiedAfterReload: true
    },
    winner: {
      winnerDeterminationTriggered: false,
      verifiedAfterReload: true
    },
    objection: { objectionPeriodConcluded: true },
    sppbj: {
      sppbjSubmitted: false,
      verifiedAfterReload: true
    },
    contract: {
      contractDrafted: false,
      verifiedAfterReload: true
    },
  };
  for (const [stageId, evidence] of Object.entries(incomplete)) {
    assert.throws(() => assertTenderStageCompletion(stageId, evidence), /belum selesai/, stageId);
  }
});

test('draf kontrak tanpa tanda tangan atau penyelesaian server tetap belum selesai', () => {
  const evidence = finalEvidence('contract');
  assert.throws(() => assertTenderStageCompletion('contract', {
    ...evidence,
    signed: false
  }), /penyelesaian server/);
  assert.throws(() => assertTenderStageCompletion('contract', {
    ...evidence,
    finalStatus: {}
  }), /Status akhir/);
  const pending = structuredClone(evidence);
  pending.serverVerification.record.status = 'Menunggu tanda tangan';
  assert.throws(() => assertTenderStageCompletion('contract', pending), /belum final/);
  assert.doesNotThrow(() => assertTenderStageCompletion('contract', evidence));
});

test('penawaran final membutuhkan status SUBMITTED dan identitas submission dari server', () => {
  const evidence = {
    statusAfter: 'Status penawaran : Sudah Dikirim',
    verifiedAfterReload: true
  };
  assert.throws(() => assertTenderStageCompletion('offer1', evidence), /server belum/);
  assert.throws(() => assertTenderStageCompletion('offer1', {
    ...evidence,
    submission: {
      status: 'WAITING_ESIGN',
      submissionId: 'qa-submission'
    },
  }), /server belum/);
  assert.doesNotThrow(() => assertTenderStageCompletion('offer1', {
    ...evidence,
    submission: {
      status: 'SUBMITTED',
      submissionId: 'qa-submission'
    },
  }));
});

test('resume menolak completed palsu pada manifest sebelum melanjutkan pembukaan', () => {
  const completed = STAGES.slice(0, STAGES.findIndex(stage => stage.id === 'opening')).map(stage => stage.id);
  const state = {
    packageType: 'Tender',
    packageId: 'qa-package',
    packageName: 'QA',
    completed,
    evidence: Object.fromEntries(completed.map(id => [id, { verifiedAt: new Date().toISOString() }])),
  };
  state.evidence.offer1 = {
    status: 'WAITING_ESIGN',
    verifiedAfterReload: true
  };
  const result = nextTenderStage(state);
  assert.equal(result.status, 'RECONCILE');
  assert.equal(result.stage.id, 'offer1');
  assert.match(result.reason, /terkirim final/);
});
