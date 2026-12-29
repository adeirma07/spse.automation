import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  stagesForScenario, assertCheckpoint, saveState
} from './workflow.js';
import { assertTenderStageCompletion } from './completion.js';
import { assertObservation, sppbjRecord } from './finalization-evidence.js';
import { isFinalContractStatus } from '../utils/contract-signing.js';

export function firstInvalidTenderCheckpoint(state) {
  const stages = stagesForScenario(state);
  for (const stageId of state.completed) {
    try {
      assertTenderStageCompletion(stageId, state.evidence?.[stageId], state);
    } catch (error) {
      return {
        stage: stages.find(stage => stage.id === stageId),
        reason: error.message
      };
    }
  }
  return null;
}

export function nextTenderStage(state, now = Date.now()) {
  const stages = stagesForScenario(state);
  if (!state) return {
    status: 'READY',
    stage: stages[0]
  };
  if (!Array.isArray(state.completed)) throw new Error('Manifest Tender rusak: completed tidak valid.');
  if (state.packageType !== 'Tender'
    || state.completed.length > stages.length
    || state.completed.some((id, i) => stages[i]?.id !== id)) throw new Error('Urutan manifest Tender tidak valid.');
  const invalid = firstInvalidTenderCheckpoint(state);
  if (invalid) return {
    status: 'RECONCILE',
    ...invalid
  };
  if (state.inFlight) return {
    status: 'RECONCILE',
    stage: stages[state.completed.length],
    reason: 'Hasil mutasi harus diperiksa pada server sebelum retry.'
  };
  if (state.completed.length === stages.length) {
    for (const stage of stages) {
      if (!state.evidence?.[stage.id]?.verifiedAt) throw new Error(`Bukti ${stage.id} belum lengkap.`);
    }
    return { status: 'COMPLETE' };
  }
  const stage = stages[state.completed.length];
  assertCheckpoint(state, stage, stages);
  if (state.retryAt) {
    const retryAt = Date.parse(state.retryAt);
    if (!Number.isFinite(retryAt)) throw new Error('Waktu retry manifest tidak valid.');
    if (retryAt > now) return {
      status: 'WAIT',
      stage,
      retryAt: state.retryAt
    };
  }
  return {
    status: 'READY',
    stage
  };
}

export function reconcileTenderOfferCheckpoint(state, stageId, evidence) {
  const stages = stagesForScenario(state);
  const invalid = firstInvalidTenderCheckpoint(state);
  const expected = invalid?.stage.id || stages[state.completed.length]?.id;
  if (!/^(?:offer|offerFile2_)[123]$/.test(stageId) || stageId !== expected) {
    throw new Error('Rekonsiliasi penawaran tidak boleh melewati checkpoint pertama yang belum valid.');
  }
  if (state.inFlight && state.inFlight !== stageId && !invalid) {
    throw new Error('Tahap inFlight berbeda; perlu rekonsiliasi khusus sebelum menulis manifest.');
  }
  const status = evidence.submission?.status;
  if (!['NONE', 'WAITING_ESIGN', 'SUBMITTED'].includes(status)) throw new Error('Status server penawaran tidak dikenal.');
  if (evidence.tenderId !== state.tenderId || evidence.actor !== stages.find(stage => stage.id === stageId)?.actor) {
    throw new Error('Identitas Tender atau aktor pada bukti rekonsiliasi tidak cocok.');
  }
  const next = structuredClone(state);
  const index = stages.findIndex(stage => stage.id === stageId);
  const invalidatedStages = status === 'SUBMITTED' ? [] : next.completed.slice(index);
  const at = evidence.verifiedAt || new Date().toISOString();
  if (status === 'SUBMITTED') {
    assertTenderStageCompletion(stageId, evidence, state);
    if (!next.completed.includes(stageId)) next.completed.push(stageId);
    next.evidence[stageId] = evidence;
  } else if (invalidatedStages.length) {
    next.invalidatedCheckpoints ||= [];
    next.invalidatedCheckpoints.push({
      at,
      reason: `Server ${stageId} masih ${status}; checkpoint sesudahnya belum sah.`,
      completed: invalidatedStages,
      evidence: Object.fromEntries(invalidatedStages.map(id => [id, next.evidence[id]])),
      previousInFlight: next.inFlight || null,
      previousFailure: next.lastFailure || null,
    });
    next.completed = next.completed.slice(0, index);
    for (const id of invalidatedStages) delete next.evidence[id];
  }
  next.reconciliationEvents ||= [];
  next.reconciliationEvents.push({
    stage: stageId,
    ...evidence,
    at,
    result: status,
    invalidatedStages,
    previousFailure: next.lastFailure || null
  });
  if (!next.inFlight || next.inFlight === stageId || invalidatedStages.length) {
    delete next.inFlight;
    delete next.inFlightActor;
    delete next.lastFailure;
    delete next.retryAt;
  }
  next.nextStage = stages[next.completed.length]?.id || null;
  return next;
}

export function saveReconciledTenderState(manifestFile, state, originalText) {
  if (fs.readFileSync(manifestFile, 'utf8') !== originalText) {
    throw new Error('Manifest Tender berubah selama rekonsiliasi. Hasil tidak ditimpa; periksa runner lain.');
  }
  saveState(manifestFile, state);
}

// A preparation mutation may succeed and navigate before its UI assertion
// finishes. Reconciliation confirms the invitation on the server, clears only
// the in-flight marker, and leaves preparation itself incomplete for a safe,
// idempotent continuation.
export function reconcileTenderPreparationRetry(state, evidence) {
  if (state.inFlight !== 'preparation'
    || state.completed.length !== 2
    || state.completed[0] !== 'ppk'
    || state.completed[1] !== 'assignment') {
    throw new Error('Rekonsiliasi persiapan hanya berlaku pada checkpoint preparation setelah assignment.');
  }
  for (const key of ['preparationBasics', 'preparationOfferChecklist', 'preparationSchedule', 'preparationQualification']) {
    if (state[key]?.verifiedAfterReload !== true) throw new Error(`Bukti parsial persiapan ${key} belum terverifikasi.`);
  }
  const expectedUrl = new URL(`/spse/lelang/${state.tenderId}/edit`, state.baseUrl).href;
  const serverConfirmed = (evidence?.responseStatus === 200 && evidence?.verifiedAfterReload === true)
    || (evidence?.verifiedAfterServerRedirect === true
      && Number(evidence?.responseStatus) >= 300 && Number(evidence?.responseStatus) < 400
      && evidence?.successNotice === true);
  if (evidence?.url !== expectedUrl || evidence?.packageId !== state.packageId
    || evidence?.tenderId !== state.tenderId || evidence?.packageName !== state.packageName
    || !serverConfirmed || evidence?.invitationSent !== true) {
    throw new Error('Server belum membuktikan undangan reviu untuk paket dan Tender exact.');
  }
  const next = structuredClone(state);
  const at = new Date().toISOString();
  next.reconciliationEvents ||= [];
  next.reconciliationEvents.push({
    stage: 'preparation',
    at,
    result: 'invitation verified; stage remains incomplete',
    evidence,
    previousFailure: next.lastFailure || null
  });
  delete next.inFlight;
  delete next.inFlightActor;
  delete next.lastFailure;
  delete next.retryAt;
  next.nextStage = 'preparation';
  return next;
}

export function reconcileTenderOpeningCheckpoint(state, evidence) {
  const stages = stagesForScenario(state);
  const expected = firstInvalidTenderCheckpoint(state)?.stage?.id || stages[state.completed.length]?.id;
  if (expected !== 'opening' || (state.inFlight && state.inFlight !== 'opening')) throw new Error('Rekonsiliasi pembukaan tidak boleh melewati tahap lain.');
  if (evidence.tenderId !== state.tenderId || evidence.packageId !== state.packageId
    || evidence.verifiedAfterReload !== true) throw new Error('Bukti pembukaan tidak cocok dengan paket.');
  assertTenderStageCompletion('opening', evidence, state);
  const providers = state.scenarioContext.providerAccounts.map(item => item.username.toLowerCase());
  const items = evidence.openOfferResponse.items;
  const identities = items.map(item => item.participantIdentity?.email?.toLowerCase());
  if (items.length !== providers.length || new Set(identities).size !== providers.length
    || !providers.every(email => identities.includes(email))
    || items.some(item => item.status !== 'DONE_SCANNING'
      || !['TECHNICAL_ADMINISTRATION_PRICE', 'TECHNICAL_ADMINISTRATION', 'ADMINISTRATION_AND_TECHNICAL', 'TECHNICAL', 'TECHNICAL_AND_ADMINISTRATION'].includes(item.docType)
      || !item.participantId || !item.fileId)) throw new Error('Hasil pembukaan belum lengkap untuk seluruh penyedia.');
  const next = structuredClone(state);
  const at = new Date().toISOString();
  next.evidence.opening = {
    ...evidence,
    verifiedAt: at
  };
  if (!next.completed.includes('opening')) next.completed.push('opening');
  next.reconciliationEvents ||= [];
  next.reconciliationEvents.push({
    stage: 'opening',
    at,
    evidence,
    previousFailure: next.lastFailure || null
  });
  delete next.inFlight;
  delete next.inFlightActor;
  delete next.lastFailure;
  delete next.retryAt;
  next.nextStage = stages[next.completed.length]?.id || null;
  return next;
}

function applyCheckpointReconciliation(state, stageId, result, incompleteReason) {
  const stages = stagesForScenario(state);
  const next = structuredClone(state);
  const index = stages.findIndex(stage => stage.id === stageId);
  const at = new Date().toISOString();
  if (result.evidence) {
    next.evidence[stageId] = {
      ...result.evidence,
      verifiedAt: at
    };
    if (stageId === 'contract' && result.evidence.ekontrak) {
      next.evidence.contractProgress = result.evidence.ekontrak;
    }
    if (!next.completed.includes(stageId)) next.completed.push(stageId);
  } else {
    const invalidated = next.completed.slice(index);
    next.invalidatedCheckpoints ||= [];
    next.invalidatedCheckpoints.push({
      at,
      reason: incompleteReason,
      completed: invalidated,
      evidence: Object.fromEntries(invalidated.map(id => [id, next.evidence[id]])),
      previousInFlight: next.inFlight || null,
      previousFailure: next.lastFailure || null
    });
    next.completed = next.completed.slice(0, index);
    for (const id of invalidated) delete next.evidence[id];
  }
  next.reconciliationEvents ||= [];
  next.reconciliationEvents.push({
    stage: stageId,
    at,
    ...result
  });
  delete next.inFlight;
  delete next.inFlightActor;
  delete next.lastFailure;
  delete next.retryAt;
  next.nextStage = stages[next.completed.length]?.id || null;
  return next;
}

export function reconcileTenderEvaluationCheckpoint(state, stageId, result) {
  const stages = stagesForScenario(state);
  const invalid = firstInvalidTenderCheckpoint(state);
  const expected = invalid?.stage?.id || state.inFlight || stages[state.completed.length]?.id;
  if (!['evaluation', 'qualificationEvaluation', 'file2Evaluation'].includes(stageId) || stageId !== expected) {
    throw new Error('Rekonsiliasi evaluasi tidak boleh melewati checkpoint pertama yang belum valid.');
  }
  if (state.inFlight && state.inFlight !== stageId && !invalid) throw new Error('Tahap inFlight berbeda.');
  if (result.evidence) {
    assertTenderStageCompletion(stageId, result.evidence, state);
  } else {
    const observed = result.observation;
    assertObservation(observed, state);
    const url = new URL(observed.url);
    if (url.pathname !== `/spse/evaluasi/${state.tenderId}` || !observed.text.includes('Hasil Evaluasi')) {
      throw new Error('Observasi evaluasi bukan untuk paket Tender exact.');
    }
  }
  return applyCheckpointReconciliation(state, stageId, result, 'Evaluasi server belum selesai untuk seluruh peserta.');
}

export function reconcileTenderFinalizationCheckpoint(state, stageId, result) {
  const stages = stagesForScenario(state);
  const invalid = firstInvalidTenderCheckpoint(state);
  const expected = invalid?.stage?.id || state.inFlight || stages[state.completed.length]?.id;
  if (!['winner', 'sppbj', 'contract'].includes(stageId) || stageId !== expected) {
    throw new Error('Rekonsiliasi tahap akhir tidak boleh melewati checkpoint pertama yang belum valid.');
  }
  if (state.inFlight && state.inFlight !== stageId && !invalid) throw new Error('Tahap inFlight berbeda.');
  if (result.evidence) {
    assertTenderStageCompletion(stageId, result.evidence, state);
  } else {
    const observed = result.observation;
    assertObservation(observed, state);
    const url = new URL(observed.url);
    if (stageId === 'winner') {
      if (url.pathname !== `/spse/lelang/${state.tenderId}` || !observed.text.includes(state.packageName)
        || !/Belum Ada Pemenang|Pemenang belum ditetapkan/i.test(observed.text)) {
        throw new Error('Server belum membuktikan ketiadaan pemenang paket exact.');
      }
    } else {
      if (url.pathname !== '/spse/sppbj/sppbjppk' || url.searchParams.get('lelangId') !== state.tenderId) {
        throw new Error('Daftar e-Kontrak bukan untuk Tender exact.');
      }
      const sppbj = state.evidence.sppbj;
      const record = sppbjRecord(observed, {
        number: sppbj?.sppbjNumber,
        id: sppbj?.sppbjId,
        provider: state.evidence.winner.winnerName
      });
      if (stageId === 'sppbj' && record) throw new Error('SPPBJ masih ada; perlukan verifikasi detail, bukan invalidasi.');
      if (stageId === 'contract' && (!record || isFinalContractStatus(record.status))) {
        throw new Error('Server belum membuktikan kontrak belum final.');
      }
    }
  }
  return applyCheckpointReconciliation(state, stageId, result, 'Hasil server tahap akhir belum selesai.');
}

// Exclusive lock across terminal and heartbeat. Never delete an unknown/stale
// lock automatically: the previous browser may still be completing a mutation.
export function acquireTenderLock(manifestFile) {
  const lockPath = `${manifestFile}.lock`;
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  let fd;
  try {
    fd = fs.openSync(lockPath, 'wx', 0o600);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Run Tender lain aktif atau terputus. Periksa lock dan proses sebelum melanjutkan.');
    throw error;
  }
  fs.writeFileSync(fd, JSON.stringify({
    pid: process.pid,
    startedAt: new Date().toISOString()
  }));
  return () => {
    fs.closeSync(fd);
    fs.unlinkSync(lockPath);
  };
}

export function acquireTenderRunLocks(scenario, lockDirectory = fileURLToPath(new URL('../runtime/tender-locks/', import.meta.url))) {
  const releases = [];
  try {
    releases.push(acquireTenderLock(scenario.manifestFile));
    const sessionId = scenario.preparation?.schedule?.trainingSessionId;
    if (sessionId) {
      const key = crypto.createHash('sha256').update(`${new URL(scenario.baseUrl).origin}\n${sessionId}`).digest('hex');
      releases.push(acquireTenderLock(path.join(lockDirectory, `${key}.json`)));
    }
    return () => {
      for (const release of releases.reverse()) release();
    };
  } catch (error) {
    for (const release of releases.reverse()) release();
    throw error;
  }
}
