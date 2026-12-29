import assert from 'node:assert/strict';
import test from 'node:test';
import { STAGES } from '../tender/workflow.js';
import { nextTenderStage, reconcileTenderOpeningCheckpoint } from '../tender/resume.js';
import { tenderFailureEvidence } from '../tender/failure-evidence.js';

function pendingOpening() {
  const completed = STAGES.slice(0, 15).map(stage => stage.id);
  const evidence = Object.fromEntries(completed.map(id => [id, { verifiedAt: '2026-10-29T00:00:00Z' }]));
  for (const id of ['offer1', 'offer2', 'offer3']) evidence[id] = {
    statusAfter: 'SUBMITTED',
    submission: {
      status: 'SUBMITTED',
      submissionId: id
    },
    verifiedAfterReload: true,
  };
  return {
    packageType: 'Tender',
    packageId: 'package-qa',
    tenderId: 'tender-qa',
    packageName: 'QA',
    completed,
    evidence,
    inFlight: 'opening',
    lastFailure: { stage: 'opening' },
    scenarioContext: { providerAccounts: [1, 2, 3].map(index => ({ username: `qa${index}@example.test` })) },
  };
}

function openedEvidence() {
  return {
    tenderId: 'tender-qa',
    packageId: 'package-qa',
    verifiedAfterReload: true,
    openOfferResponse: {
      items: [1, 2, 3].map(index => ({
        fileId: `file-${index}`,
        participantId: `participant-${index}`,
        status: 'DONE_SCANNING',
        docType: 'TECHNICAL_ADMINISTRATION_PRICE',
        participantIdentity: { email: `qa${index}@example.test` },
      }))
    },
  };
}

test('rekonsiliasi pembukaan hanya menambahkan checkpoint setelah tiga dokumen final cocok', () => {
  const before = pendingOpening();
  const next = reconcileTenderOpeningCheckpoint(before, openedEvidence());
  assert.equal(next.completed.length, 16);
  assert.equal(nextTenderStage(next).stage.id, 'evaluation');
  assert.equal(next.inFlight, undefined);
  assert.deepEqual(next.evidence.offer3, before.evidence.offer3);
  assert.equal(next.reconciliationEvents.at(-1).previousFailure.stage, 'opening');
  assert.equal(before.inFlight, 'opening');
  assert.equal(before.completed.length, 15);
});

test('pembukaan kosong, identitas berbeda, atau pemindaian belum selesai tidak direkonsiliasi', () => {
  for (const mutate of [
    value => { value.openOfferResponse.items = []; },
    value => { value.openOfferResponse.items.pop(); },
    value => { value.openOfferResponse.items[0].status = 'SCANNING'; },
    value => { value.openOfferResponse.items[0].participantIdentity.email = 'other@example.test'; },
    value => { value.verifiedAfterReload = false; },
    value => { value.tenderId = 'other'; },
  ]) {
    const evidence = openedEvidence();
    mutate(evidence);
    assert.throws(() => reconcileTenderOpeningCheckpoint(pendingOpening(), evidence));
  }
});

test('status layanan pemindaian tercatat BLOCKED beserta request ID tanpa meluluskan tahap', () => {
  const error = new Error('document is still being scanned');
  error.name = 'TenderOpeningProcessingError';
  error.serviceEvidence = {
    operation: 'procurementTenderOfferOpen',
    httpStatus: 200,
    code: 'Processing',
    reqId: 'qa-request'
  };
  const failure = tenderFailureEvidence(error, {});
  assert.equal(failure.status, 'BLOCKED');
  assert.equal(failure.service.reqId, 'qa-request');
  const before = pendingOpening();
  before.completed.pop();
  assert.throws(() => reconcileTenderOpeningCheckpoint(before, openedEvidence()), /melewati/);
});
