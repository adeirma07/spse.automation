import { assertEvaluationCompleted } from '../utils/evaluation-completion.js';
import { assertFinalContractStatus } from '../utils/contract-signing.js';
import { assertFinalizationEvidence } from './finalization-evidence.js';

// A page visit or a successful click is not a completed procurement stage.
export function isFinalTenderOfferStatus(text) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (/WAITING_ESIGN|NOT_SUBMITTED|Belum\s*Dikirim|Menunggu\s*Tanda\s*Tangan|Siap\s*Ditandatangani/i.test(value)) return false;
  return /^(SUBMITTED|SIGNED|COMPLETED)$/.test(value)
    || /Status penawaran\s*:\s*(Sudah Dikirim|Terkirim|Dikirim)\b/i.test(value)
    || /Sudah\s*dikirim\s*pada\s*:\s*\d/i.test(value);
}

export function assertTenderStageCompletion(stageId, evidence, expectedState) {
  const require = (condition, message) => {
    if (!condition) throw new Error(`Tahap ${stageId} belum selesai: ${message}`);
  };
  require(evidence && typeof evidence === 'object', 'bukti hasil server belum tersedia.');
  if (/^(?:offer|offerFile2_)[123]$/.test(stageId)) {
    require(isFinalTenderOfferStatus(evidence.statusAfter || evidence.status), 'penawaran harus terkirim final, termasuk tanda tangan.');
    require(evidence.verifiedAfterReload === true, 'status pengiriman harus dibaca ulang dari server.');
    require(evidence.submission?.status === 'SUBMITTED'
      && (Boolean(evidence.submission.submissionId) || evidence.signedOfferAvailable === true),
    'server belum mengonfirmasi submission sebagai SUBMITTED.');
  }
  if (stageId === 'opening') {
    require(Array.isArray(evidence.openOfferResponse?.items) && evidence.openOfferResponse.items.length > 0,
      'hasil pembukaan tidak memuat penawaran yang berhasil dibuka.');
  }
  if (['evaluation', 'qualificationEvaluation', 'file2Evaluation'].includes(stageId)) {
    require(Array.isArray(evidence.results) && evidence.results.length > 0
      && evidence.results.every(result => result.persisted === true), 'hasil evaluasi peserta belum tersimpan dan terverifikasi.');
    for (const result of evidence.results) assertEvaluationCompleted(result.sections, evidence.sectionKeys || undefined);
    require(evidence.results.length === evidence.participants?.length, 'sebagian peserta belum dievaluasi.');
  }
  if (stageId === 'qualification' || stageId === 'qualificationProof') {
    require(evidence.proofTabEvidence?.persisted === true, 'hasil pembuktian kualifikasi belum tersimpan.');
    const results = evidence.proofTabEvidence?.results;
    require(Array.isArray(results) && results.length > 0 && results.length === evidence.participants?.length
      && results.every(result => result.invitation?.persisted === true && result.verification?.persisted === true
        && result.checklist?.persisted === true && result.proof?.persisted === true),
    'undangan, verifikasi, dan pembuktian seluruh peserta harus terverifikasi.');
  }
  if (stageId === 'shortlist') {
    require(evidence.decisionConfirmed === true && evidence.announcementSent === true && evidence.verifiedAfterReload === true,
      'penetapan dan pengumuman hasil prakualifikasi harus terverifikasi setelah reload.');
  }
  const requireFinalization = () => {
    try {
      assertFinalizationEvidence(stageId, evidence, expectedState);
    } catch (error) {
      throw new Error(`Tahap ${stageId} belum selesai: ${error.message}`);
    }
  };
  if (stageId === 'winner') {
    require(Boolean(evidence.winnerId) && evidence.bahpPersisted === true && evidence.announced === true,
      'BAHP, identitas pemenang, dan pengumumannya harus terverifikasi.');
    requireFinalization();
  }
  if (stageId === 'objection' || stageId === 'prequalificationObjection') {
    require(evidence.objectionPeriodConcluded === true
      && evidence.pendingObjections === 0
      && evidence.objectionsVerifiedAfterReload === true,
    'masa sanggah harus berakhir tanpa sanggahan yang belum diselesaikan.');
  }
  if (stageId === 'negotiation') {
    require(Boolean(evidence.winnerId) && Number.isFinite(evidence.negotiatedPrice)
      && evidence.negotiatedPrice > 0 && evidence.persisted === true
      && evidence.verifiedAfterReload === true,
    'hasil klarifikasi dan negosiasi teknis & biaya harus tersimpan dan terverifikasi.');
  }
  if (stageId === 'sppbj') {
    require(evidence.sppbjSubmitted === true && evidence.persisted === true
      && Boolean(evidence.sppbjNumber) && Boolean(evidence.sppbjId),
    'penerbitan SPPBJ belum terverifikasi dari server.');
    requireFinalization();
  }
  if (stageId === 'contract') {
    const manualCompleted = evidence.completionMode === 'SPSE_ECONTRACT' && evidence.serverCompleted === true;
    require(evidence.contractDrafted === true && evidence.persisted === true
      && (evidence.signed === true || manualCompleted),
    'kontrak harus tersimpan dan memiliki tanda tangan atau penyelesaian server sampai status final.');
    assertFinalContractStatus(evidence.finalStatus);
    requireFinalization();
  }
  return evidence;
}
