import assert from 'node:assert/strict';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
const target = process.env.TENDER_COMPLETION_MODULE
  ? pathToFileURL(process.env.TENDER_COMPLETION_MODULE).href
  : new URL('../tender/completion.js', import.meta.url).href;
const { assertTenderStageCompletion } = await import(target);

test('preset Cirebon dan flag OPSI_B tidak dapat meluluskan evidence yang belum selesai', t => {
  const keys = ['SPSE_TENDER_SCENARIO', 'SPSE_TENDER_OPSI_B'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  const incomplete = {
    offer1: {
      status: 'WAITING_ESIGN',
      proceedWith: 'PRIVY',
      submissionId: 'qa-pending'
    },
    offer2: {
      status: 'NOT_SUBMITTED',
      note: 'Eksplorasi UI'
    },
    opening: {
      dekripsiTriggered: true,
      participantCount: 3,
      evalUrl: '/evaluasi/qa',
      openOfferResponse: { items: [] }
    },
    evaluation: {
      firstParticipantDetail: { url: '/detail' },
      participants: [{ name: 'QA' }]
    },
    qualification: {
      proofTabEvidence: {
        persisted: true,
        detailUrl: '/detail',
        formVisible: false
      }
    },
    winner: {
      winnerDeterminationTriggered: false,
      penetapanSchedule: {},
      pengumumanSchedule: {}
    },
    sppbj: {
      sppbjNumber: 'QA/01',
      schedule: {},
      verifiedAfterReload: true,
      sppbjSubmitted: false
    },
    contract: {
      contractNumber: 'QA/01',
      schedule: {},
      verifiedAfterReload: true,
      contractDrafted: false
    },
  };
  for (const scenario of ['cirebon-dishub', 'cirebon-2tahap']) {
    process.env.SPSE_TENDER_SCENARIO = scenario;
    process.env.SPSE_TENDER_OPSI_B = 'true';
    for (const [id, evidence] of Object.entries(incomplete)) {
      assert.throws(() => assertTenderStageCompletion(id, evidence), /belum selesai/, `${scenario}: ${id}`);
    }
  }
});

test('WAITING_ESIGN dengan proceedWith PRIVY dan submissionId tetap belum selesai', () => {
  assert.throws(() => assertTenderStageCompletion('offer1', {
    status: 'WAITING_ESIGN',
    proceedWith: 'PRIVY',
    submissionId: 'qa-pending',
    verifiedAfterReload: true,
  }), /belum selesai/);
});

test('NOT_SUBMITTED tetap belum selesai meskipun diberi catatan eksplorasi', () => {
  assert.throws(() => assertTenderStageCompletion('offer2', {
    status: 'NOT_SUBMITTED',
    note: 'Lanjutkan eksplorasi UI',
  }), /belum selesai/);
});

test('klik dekripsi dan daftar peserta tidak boleh meluluskan hasil pembukaan kosong', () => {
  assert.throws(() => assertTenderStageCompletion('opening', {
    dekripsiTriggered: true,
    participantCount: 3,
    evalUrl: 'https://example.test/evaluasi/qa',
    openOfferResponse: { items: [] },
    verifiedAfterReload: true,
  }), /belum selesai/);
});

test('penawaran yang terverifikasi SUBMITTED tetap bisa selesai', () => {
  assert.doesNotThrow(() => assertTenderStageCompletion('offer1', {
    statusAfter: 'Status penawaran : Sudah Dikirim',
    verifiedAfterReload: true,
    submission: {
      status: 'SUBMITTED',
      submissionId: 'qa-submitted'
    },
  }));
});
