const statusSequence = [
  'FLOW5_EXPLANATION_COMPLETED',
  'FLOW6_SUBMISSION_COMPLETED',
  'FLOW7_QUALIFICATION_PROVEN',
  'FLOW8_NEGOTIATION_COMPLETED',
  'FLOW9_WINNER_SET',
  'FLOW10_SPPBJ_COMPLETED',
  'FLOW11_CONTRACT_DRAFT_SAVED',
  'FLOW11_CONTRACT_INVITATION_SENT',
  'FLOW11_CONTRACT_SIGNED',
];

export const NINE_STAGE_STATUS_SEQUENCE = Object.freeze([...statusSequence]);

const statusRank = new Map(
  NINE_STAGE_STATUS_SEQUENCE.map((status, index) => [status, index])
);

const resumeEvidenceGates = Object.freeze([
  Object.freeze({
    stageNumber: 3,
    stageName: 'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
    evidenceField: 'flow7EvaluationValidatedAt',
  }),
  Object.freeze({
    stageNumber: 7,
    stageName: 'Pengumuman Pemenang',
    evidenceField: 'flow10WinnerAnnouncementValidatedAt',
  }),
]);

function normalizeKnownStatus(status, label) {
  if (typeof status !== 'string' || !statusRank.has(status)) {
    throw new Error(
      `${label} tidak dikenal dalam urutan sembilan tahap: ${status || '-'}.`
    );
  }
  return status;
}

/**
 * Mengembalikan status final sembilan tahap mulai dari status minimum.
 * Dipakai oleh tahap tanpa transisi status (Evaluasi dan Pengumuman) agar
 * skenario tersebut aman dijalankan ulang pada manifest yang sudah maju.
 */
export function getStatusesAtOrBeyond(minimumStatus) {
  const normalizedMinimum = normalizeKnownStatus(
    minimumStatus,
    'Status minimum'
  );
  return NINE_STAGE_STATUS_SEQUENCE.slice(statusRank.get(normalizedMinimum));
}

/**
 * Memastikan status manifest sudah mencapai status minimum tahap. Status yang
 * lebih maju tetap sah, termasuk saat tahap Evaluasi/Pengumuman dijalankan
 * ulang tanpa menurunkan status manifest.
 */
export function assertStatusAtOrBeyond(actualStatus, minimumStatus, context) {
  const normalizedActual = normalizeKnownStatus(
    actualStatus,
    'Status manifest'
  );
  const normalizedMinimum = normalizeKnownStatus(
    minimumStatus,
    'Status minimum'
  );
  if (statusRank.get(normalizedActual) < statusRank.get(normalizedMinimum)) {
    throw new Error(
      `${context || 'Tahap'} membutuhkan status minimal ${normalizedMinimum}, `
      + `aktual ${normalizedActual}.`
    );
  }
  return normalizedActual;
}

/**
 * Mencegah --from-stage melewati tahap yang tidak memiliki status tersendiri.
 * Tanpa gate ini, resume dari tahap 4/8 dapat tampak valid hanya dari status,
 * walaupun Evaluasi atau Pengumuman belum pernah berhasil divalidasi.
 */
export function assertResumeEvidenceGates(manifest, fromStage) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Manifest wajib tersedia untuk memvalidasi resume tahap.');
  }
  if (!Number.isInteger(fromStage) || fromStage < 1 || fromStage > 9) {
    throw new Error('--from-stage harus berupa angka 1 sampai 9.');
  }

  const missingGates = resumeEvidenceGates.filter(({
    stageNumber,
    evidenceField,
  }) => fromStage > stageNumber && !manifest[evidenceField]);
  if (missingGates.length > 0) {
    const details = missingGates.map(({
      stageNumber,
      stageName,
      evidenceField,
    }) => (
      `Tahap ${stageNumber} ${stageName} (${evidenceField})`
    )).join(', ');
    throw new Error(
      `--from-stage ${fromStage} tidak boleh melewati evidence yang belum `
      + `tersedia: ${details}. Jalankan kembali dari tahap paling awal yang `
      + 'belum memiliki evidence.'
    );
  }
  return manifest;
}
