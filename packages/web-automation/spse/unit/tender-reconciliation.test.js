import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  nextTenderStage, reconcileTenderOfferCheckpoint, saveReconciledTenderState, acquireTenderRunLocks
} from '../tender/resume.js';
import { STAGES } from '../tender/workflow.js';

function bypassedState() {
  const completed = STAGES.slice(0, STAGES.findIndex(stage => stage.id === 'evaluation')).map(stage => stage.id);
  return {
    packageType: 'Tender',
    tenderId: 'qa-tender',
    packageId: 'qa-package',
    packageName: 'QA',
    completed,
    evidence: Object.fromEntries(completed.map(id => [id, { verifiedAt: '2026-10-29T00:00:00Z' }])),
    inFlight: 'evaluation',
    lastFailure: {
      stage: 'evaluation',
      error: { message: 'Form tidak tersedia' }
    },
  };
}

test('dua manifest pada kelas QA yang sama tidak boleh berjalan bersamaan', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tender-class-lock-'));
  const lockDirectory = path.join(dir, 'class-locks');
  const scenario = name => ({
    manifestFile: path.join(dir, `${name}.json`),
    baseUrl: 'https://qa.example.test/spse/',
    preparation: { schedule: { trainingSessionId: 'QA_Test' } },
  });
  let releaseFirst;
  let releaseSecond;
  try {
    releaseFirst = acquireTenderRunLocks(scenario('first'), lockDirectory);
    assert.throws(() => acquireTenderRunLocks(scenario('second'), lockDirectory), /Run Tender lain/);
    assert.equal(fs.existsSync(`${scenario('second').manifestFile}.lock`), false);
    const separate = scenario('second');
    separate.preparation.schedule.trainingSessionId = 'QA_Other';
    releaseSecond = acquireTenderRunLocks(separate, lockDirectory);
    releaseSecond();
    releaseSecond = null;
    releaseFirst();
    releaseFirst = null;
    releaseSecond = acquireTenderRunLocks(scenario('second'), lockDirectory);
  } finally {
    releaseSecond?.();
    releaseFirst?.();
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});

function offerEvidence(status) {
  return {
    actor: 'provider',
    tenderId: 'qa-tender',
    verifiedAfterReload: true,
    statusAfter: status === 'SUBMITTED' ? 'Status penawaran : Sudah Dikirim' : 'Status penawaran : Belum Dikirim',
    submission: {
      status,
      submissionId: 'qa-submission'
    },
    verifiedAt: '2026-10-29T00:00:00Z',
  };
}

test('checkpoint invalid lebih awal didahulukan dari inFlight evaluasi', () => {
  const state = bypassedState();
  assert.equal(nextTenderStage(state).stage.id, 'offer1');
  const reconciled = reconcileTenderOfferCheckpoint(state, 'offer1', offerEvidence('WAITING_ESIGN'));
  assert.equal(reconciled.completed.length, 12);
  assert.equal(reconciled.nextStage, 'offer1');
  assert.equal(reconciled.inFlight, undefined);
  assert.deepEqual(reconciled.invalidatedCheckpoints[0].completed, ['offer1', 'offer2', 'offer3', 'opening']);
  assert.equal(reconciled.invalidatedCheckpoints[0].previousInFlight, 'evaluation');
  assert.equal(reconciled.invalidatedCheckpoints[0].previousFailure.stage, 'evaluation');
  assert.equal(state.completed.length, 16);
  assert.equal(state.inFlight, 'evaluation');
});

test('SUBMITTED memperbaiki evidence tahap yang sama tanpa meluluskan penawaran lainnya', () => {
  const reconciled = reconcileTenderOfferCheckpoint(bypassedState(), 'offer1', offerEvidence('SUBMITTED'));
  assert.equal(reconciled.completed.length, 16);
  assert.equal(reconciled.evidence.offer1.submission.status, 'SUBMITTED');
  assert.equal(nextTenderStage(reconciled).stage.id, 'offer2');
});

test('rekonsiliasi menolak skip, status tidak dikenal, dan identitas Tender yang berbeda', () => {
  const state = bypassedState();
  assert.throws(() => reconcileTenderOfferCheckpoint(state, 'offer2', offerEvidence('NONE')), /melewati/);
  assert.throws(() => reconcileTenderOfferCheckpoint(state, 'offer1', offerEvidence('UNKNOWN')), /tidak dikenal/);
  assert.throws(() => reconcileTenderOfferCheckpoint(state, 'offer1', {
    ...offerEvidence('NONE'),
    tenderId: 'other'
  }), /tidak cocok/);
});

test('rekonsiliasi tidak menimpa manifest yang diubah runner lain saat browser berjalan', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tender-reconcile-'));
  try {
    const file = path.join(dir, 'manifest.json');
    const originalText = JSON.stringify({ completed: ['ppk'] });
    fs.writeFileSync(file, originalText);
    saveReconciledTenderState(file, { completed: ['ppk', 'assignment'] }, originalText);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).completed, ['ppk', 'assignment']);
    assert.throws(() => saveReconciledTenderState(file, { completed: ['ppk'] }, originalText), /berubah selama rekonsiliasi/);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).completed, ['ppk', 'assignment']);
  } finally {
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});
