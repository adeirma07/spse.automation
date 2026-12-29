import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const PL_POKJA_NEXT_FLOW_BY_STATUS = Object.freeze({
  SENT_TO_UKPBJ: 2,
  SENT_TO_POKJA: 3,
  POKJA_1_APPROVED: 3,
  POKJA_2_APPROVED: 3,
  POKJA_APPROVED: 4,
  ACCEPTED_BY_PROVIDER: 5,
  FLOW5_PROVIDER_QUESTIONS_SENT: 5,
  FLOW5_EXPLANATION_COMPLETED: 6,
  FLOW6_QUALIFICATION_SENT: 6,
  FLOW6_OFFER_LETTER_SENT: 6,
  FLOW6_TECHNICAL_SENT: 6,
  FLOW6_PRICE_SAVED: 6,
});

const PL_POKJA_COMPLETED_ORDER_BY_STATUS = Object.freeze({
  SENT_TO_UKPBJ: 1,
  SENT_TO_POKJA: 2,
  POKJA_1_APPROVED: 2,
  POKJA_2_APPROVED: 2,
  POKJA_APPROVED: 3,
  ACCEPTED_BY_PROVIDER: 4,
  FLOW5_PROVIDER_QUESTIONS_SENT: 4,
  FLOW5_EXPLANATION_COMPLETED: 5,
  FLOW6_QUALIFICATION_SENT: 5,
  FLOW6_OFFER_LETTER_SENT: 5,
  FLOW6_TECHNICAL_SENT: 5,
  FLOW6_PRICE_SAVED: 5,
  FLOW6_SUBMISSION_COMPLETED: 6,
  FLOW7_QUALIFICATION_PROVEN: 8,
  FLOW8_NEGOTIATION_COMPLETED: 9,
  FLOW9_WINNER_SET: 10,
  FLOW10_SPPBJ_COMPLETED: 12,
  FLOW11_CONTRACT_DRAFT_SAVED: 12,
  FLOW11_CONTRACT_INVITATION_SENT: 12,
  FLOW11_CONTRACT_SIGNED: 13,
});

function readManifestInfoSafe(manifestPath) {
  if (!manifestPath || !fs.existsSync(manifestPath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!data || typeof data !== 'object') return null;
    return {
      status: typeof data.status === 'string' ? data.status : null,
      flow7EvaluationValidatedAt: Boolean(data.flow7EvaluationValidatedAt),
      flow10WinnerAnnouncementValidatedAt: Boolean(data.flow10WinnerAnnouncementValidatedAt),
      packageId: data.packageId || data.procurementPackageId || null,
      procurementPackageId: data.procurementPackageId || null,
      packageName: data.packageName || data.package?.name || null,
      hps: data.hps ?? null,
    };
  } catch {
    return null;
  }
}

export function resolvePlPokjaNextNineStage(info) {
  if (!info?.status) return 1;
  switch (info.status) {
  case 'ACCEPTED_BY_PROVIDER':
  case 'FLOW5_PROVIDER_QUESTIONS_SENT':
    return 1;
  case 'FLOW5_EXPLANATION_COMPLETED':
  case 'FLOW6_QUALIFICATION_SENT':
  case 'FLOW6_OFFER_LETTER_SENT':
  case 'FLOW6_TECHNICAL_SENT':
  case 'FLOW6_PRICE_SAVED':
    return 2;
  case 'FLOW6_SUBMISSION_COMPLETED':
    return info.flow7EvaluationValidatedAt ? 4 : 3;
  case 'FLOW7_QUALIFICATION_PROVEN':
    return 5;
  case 'FLOW8_NEGOTIATION_COMPLETED':
    return 6;
  case 'FLOW9_WINNER_SET':
    return info.flow10WinnerAnnouncementValidatedAt ? 8 : 7;
  case 'FLOW10_SPPBJ_COMPLETED':
  case 'FLOW11_CONTRACT_DRAFT_SAVED':
  case 'FLOW11_CONTRACT_INVITATION_SENT':
    return 9;
  case 'FLOW11_CONTRACT_SIGNED':
    return null;
  default:
    return 1;
  }
}

export function describeManifestProgress(manifestInfo, method = 'pl-pokja') {
  if (!manifestInfo?.status || method !== 'pl-pokja') return null;
  const stageList = SPSE_STAGES_BY_METHOD[method];
  const { status } = manifestInfo;

  if (status === 'FLOW11_CONTRACT_SIGNED') {
    return {
      status,
      completedOrder: stageList.length,
      nextStageValue: null,
      nextStageName: null,
      isComplete: true,
      summaryText: 'Semua tahap (Flow 1 s.d. E-Kontrak) sudah selesai.',
    };
  }

  let completedOrder = PL_POKJA_COMPLETED_ORDER_BY_STATUS[status] ?? 0;
  if (status === 'FLOW6_SUBMISSION_COMPLETED' && manifestInfo.flow7EvaluationValidatedAt) {
    completedOrder = 7;
  } else if (status === 'FLOW9_WINNER_SET' && manifestInfo.flow10WinnerAnnouncementValidatedAt) {
    completedOrder = 11;
  }

  const nextFlow = PL_POKJA_NEXT_FLOW_BY_STATUS[status];
  let nextStage = null;
  if (nextFlow && nextFlow <= 6) {
    nextStage = stageList.find((item) => item.to === nextFlow) || null;
  } else {
    const nextNineStage = resolvePlPokjaNextNineStage(manifestInfo);
    if (nextNineStage) {
      nextStage = stageList.find((item) => (item.toStage || item.nineStage) === nextNineStage) || null;
    }
  }

  return {
    status,
    completedOrder,
    nextStageValue: nextStage?.value || null,
    nextStageName: nextStage?.name || null,
    isComplete: false,
    summaryText: nextStage
      ? `Selesai s.d. tahap ${completedOrder}. Lanjut otomatis dari: ${nextStage.shortName}.`
      : `Status saat ini: ${status}.`,
  };
}

export const SPSE_PACKAGE_TYPES = [
  {
    value: 'non-tender',
    name: 'Non-Tender',
    description: 'Penunjukan Langsung (Pokja / PP OAP) dan Pengadaan Langsung',
  },
  {
    value: 'tender',
    name: 'Tender & Seleksi',
    description: 'Skenario Tender / Seleksi 22–31 tahap s.d. e-Kontrak & Pembayaran',
  },
];

export const SPSE_METHODS_BY_TYPE = {
  'non-tender': [
    {
      value: 'pl-pokja',
      name: 'Penunjukan Langsung (Pokja)',
      description: 'PPK → UKPBJ → Pokja → Penyedia → Evaluasi → SPPBJ → e-Kontrak & Pembayaran',
      supportsSession: true,
      supportsCombinedEcontract: true,
      topology: 'pl-pokja',
    },
    {
      value: 'pl-pp',
      name: 'Penunjukan Langsung (Pejabat Pengadaan / OAP)',
      description: 'Lanjutkan draft OAP melalui 1 Pejabat Pengadaan (PP) hingga e-Kontrak',
      supportsSession: true,
      supportsCombinedEcontract: false,
      topology: 'pl-pp',
    },
    {
      value: 'pengadaan-langsung',
      name: 'Pengadaan Langsung (PP)',
      description: 'PPK langsung ke Pejabat Pengadaan (PP) hingga e-Kontrak',
      supportsSession: false,
      supportsCombinedEcontract: false,
      topology: 'pengadaan-langsung',
    },
  ],
  tender: [
    {
      value: 'cirebon-dishub',
      name: 'Tender — Pascakualifikasi 1 File (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-dishub (22 tahap s.d. e-Kontrak & Pembayaran)',
      topology: 'standard',
    },
    {
      value: 'cirebon-barang-1file',
      name: 'Tender — Pascakualifikasi 1 File (Pengadaan Barang)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-barang-1file (22 tahap s.d. e-Kontrak & Pembayaran)',
      topology: 'standard',
    },
    {
      value: 'cirebon-pasca-2file',
      name: 'Tender — Pascakualifikasi 2 File (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-pasca-2file (22 tahap dasar)',
      topology: 'standard',
    },
    {
      value: 'cirebon-pasca-1tahap',
      name: 'Tender — Pascakualifikasi 1 Tahap (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-pasca-1tahap (22 tahap dasar)',
      topology: 'standard',
    },
    {
      value: 'cirebon-pasca-2tahap',
      name: 'Tender — Pascakualifikasi 2 Tahap (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-pasca-2tahap (22 tahap dasar)',
      topology: 'standard',
    },
    {
      value: 'cirebon-pra-1file',
      name: 'Tender — Prakualifikasi 1 File (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-pra-1file (override RUP via Custom)',
      topology: 'standard',
    },
    {
      value: 'cirebon-pra-1tahap',
      name: 'Tender — Prakualifikasi 1 Tahap (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-pra-1tahap (22 tahap dasar)',
      topology: 'standard',
    },
    {
      value: 'cirebon-2tahap',
      name: 'Tender — Prakualifikasi 2 Tahap (Konstruksi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-2tahap (30 tahap: Prakualifikasi, File I/II, e-Kontrak)',
      topology: 'two-stage',
    },
    {
      value: 'cirebon-seleksi-2file',
      name: 'Seleksi — Prakualifikasi 2 File (Jasa Konsultansi)',
      description: 'SPSE_TENDER_SCENARIO=cirebon-seleksi-2file (31 tahap: Kualitas & Biaya + Negosiasi)',
      topology: 'seleksi-2file',
    },
    {
      value: 'legacy',
      name: 'Tender — Legacy Preset',
      description: 'SPSE_TENDER_SCENARIO=legacy (22 tahap dasar)',
      topology: 'standard',
    },
  ],
};

const TENDER_STAGE_DEFS_STANDARD = [
  ['ppk', 'ppk', 'Inisiasi paket, HPS/KBKI dan DPP'],
  ['assignment', 'kuppbj', 'Reviu DPP dan penugasan tiga Pokja'],
  ['preparation', 'pokja1', 'Reviu, parameter, kualifikasi, Dokmil dan jadwal'],
  ['approval1', 'pokja1', 'Persetujuan Pokja 1'],
  ['approval2', 'pokja2', 'Persetujuan Pokja 2'],
  ['approval3', 'pokja3', 'Persetujuan Pokja 3'],
  ['announcement', 'pokja1', 'Verifikasi kuorum dan pengumuman Tender'],
  ['registration', 'provider', 'Pendaftaran penyedia dan Pakta Integritas'],
  ['clarification', 'pokja1', 'Pemberian penjelasan'],
  ['qualificationSubmission1', 'provider', 'Pengiriman Data Kualifikasi penyedia 1'],
  ['qualificationSubmission2', 'provider2', 'Pengiriman Data Kualifikasi penyedia 2'],
  ['qualificationSubmission3', 'provider3', 'Pengiriman Data Kualifikasi penyedia 3'],
  ['offer1', 'provider', 'Pemasukan penawaran SPSE penyedia 1'],
  ['offer2', 'provider2', 'Pemasukan penawaran SPSE penyedia 2'],
  ['offer3', 'provider3', 'Pemasukan penawaran SPSE penyedia 3'],
  ['opening', 'pokja1', 'Pembukaan penawaran'],
  ['evaluation', 'pokja1', 'Evaluasi penawaran & sinkronisasi SIKaP'],
  ['qualification', 'pokja1', 'Pembuktian kualifikasi'],
  ['winner', 'pokja1', 'BAHP, penetapan & pengumuman pemenang'],
  ['objection', 'pokja1', 'Penyelesaian masa sanggah'],
  ['sppbj', 'ppk', 'Penerbitan SPPBJ'],
  ['contract', 'ppk', 'E-Kontrak, Pembayaran & verifikasi tanda tangan'],
];

const TENDER_STAGE_DEFS_PREQUAL_COMMON = [
  ['ppk', 'ppk', 'PPK Buat Paket'],
  ['assignment', 'kuppbj', 'Kepala UKPBJ Tetapkan Pokja'],
  ['preparation', 'pokja1', 'Pokja Persiapan Pemilihan'],
  ['approval1', 'pokja1', 'Pokja 1 Setujui Dokumen'],
  ['approval2', 'pokja2', 'Pokja 2 Setujui Dokumen'],
  ['approval3', 'pokja3', 'Pokja 3 Setujui Dokumen'],
  ['announcement', 'pokja1', 'Pokja Umumkan Prakualifikasi'],
  ['registration', 'provider', 'Penyedia Daftar Prakualifikasi & Download Dokumen'],
  ['qualificationClarification', 'pokja1', 'Penjelasan Dokumen Prakualifikasi'],
  ['qualificationSubmission1', 'provider', 'Penyedia 1 Kirim Persyaratan Kualifikasi'],
  ['qualificationSubmission2', 'provider2', 'Penyedia 2 Kirim Persyaratan Kualifikasi'],
  ['qualificationSubmission3', 'provider3', 'Penyedia 3 Kirim Persyaratan Kualifikasi'],
  ['qualificationEvaluation', 'pokja1', 'Evaluasi Dokumen Kualifikasi'],
  ['qualificationProof', 'pokja1', 'Pembuktian Kualifikasi'],
  ['shortlist', 'pokja1', 'Penetapan & Pengumuman Hasil Prakualifikasi'],
  ['prequalificationObjection', 'pokja1', 'Penyelesaian Masa Sanggah Prakualifikasi'],
  ['clarification', 'pokja1', 'Pemberian Penjelasan'],
  ['offer1', 'provider', 'Penyedia 1 Upload Penawaran'],
  ['offer2', 'provider2', 'Penyedia 2 Upload Penawaran'],
  ['offer3', 'provider3', 'Penyedia 3 Upload Penawaran'],
];

const TENDER_STAGE_DEFS_2TAHAP = [
  ...TENDER_STAGE_DEFS_PREQUAL_COMMON,
  ['opening', 'pokja1', 'Pembukaan File I: Administrasi dan Teknis'],
  ['evaluation', 'pokja1', 'Evaluasi File I, Penyetaraan & Pengumuman Teknis'],
  ['offerFile2_1', 'provider', 'Penyedia 1 Upload Penawaran File II (Harga)'],
  ['offerFile2_2', 'provider2', 'Penyedia 2 Upload Penawaran File II (Harga)'],
  ['offerFile2_3', 'provider3', 'Penyedia 3 Upload Penawaran File II (Harga)'],
  ['file2Evaluation', 'pokja1', 'Pembukaan & Evaluasi File II: Harga'],
  ['winner', 'pokja1', 'Penetapan & Pengumuman Pemenang'],
  ['objection', 'pokja1', 'Penyelesaian Masa Sanggah'],
  ['sppbj', 'ppk', 'PPK Terbitkan SPPBJ'],
  ['contract', 'ppk', 'PPK Simpan & Selesaikan e-Kontrak'],
];

const TENDER_STAGE_DEFS_SELEKSI_2FILE = [
  ...TENDER_STAGE_DEFS_PREQUAL_COMMON,
  ['opening', 'pokja1', 'Pembukaan File I: Administrasi dan Teknis'],
  ['evaluation', 'pokja1', 'Evaluasi File I: Administrasi, Teknis & Nilai Teknis'],
  ['offerFile2_1', 'provider', 'Penyedia 1 Upload Penawaran File II (Harga)'],
  ['offerFile2_2', 'provider2', 'Penyedia 2 Upload Penawaran File II (Harga)'],
  ['offerFile2_3', 'provider3', 'Penyedia 3 Upload Penawaran File II (Harga)'],
  ['file2Evaluation', 'pokja1', 'Pembukaan & Evaluasi File II: Biaya & Kombinasi'],
  ['winner', 'pokja1', 'Penetapan & Pengumuman Pemenang Seleksi'],
  ['objection', 'pokja1', 'Penyelesaian Masa Sanggah'],
  ['negotiation', 'pokja1', 'Klarifikasi dan Negosiasi Teknis dan Biaya'],
  ['sppbj', 'ppk', 'PPK Terbitkan SPPBJ'],
  ['contract', 'ppk', 'PPK Simpan & Selesaikan e-Kontrak'],
];

function buildTenderStages(scenario, defs = TENDER_STAGE_DEFS_STANDARD) {
  const stages = defs.map(([id, actor, title], index) => ({
    value: id,
    order: index + 1,
    actor,
    name: `${index + 1}. ${title} (${actor.toUpperCase()})`,
    shortName: title,
    runner: 'tender',
    scenario,
    stage: id,
  }));
  stages.push({
    value: 'resume',
    order: stages.length + 1,
    actor: 'auto',
    name: '>> Lanjutkan Tahap Berikutnya (Resume Manifest)',
    shortName: 'Resume dari manifest terakhir',
    runner: 'tender-resume',
    scenario,
  });
  return stages;
}

/**
 * Urutan tahap pl-pokja disinkronkan dengan:
 * - packages/web-automation/scripts/run-spse-flow1-6.mjs (flow 1-6)
 * - packages/web-automation/scripts/run-spse-nine-stages.mjs (stage 1-9)
 */
const PL_POKJA_STAGES = [
  {
    value: 'flow1',
    order: 1,
    actor: 'ppk',
    name: '1. PPK membuat paket (Flow 1)',
    shortName: 'PPK membuat paket',
    runner: 'flow1-6',
    to: 1,
  },
  {
    value: 'flow2',
    order: 2,
    actor: 'kuppbj',
    name: '2. Kepala UKPBJ mengirim paket ke Pokja (Flow 2)',
    shortName: 'Approval UKPBJ',
    runner: 'flow1-6',
    to: 2,
  },
  {
    value: 'flow3',
    order: 3,
    actor: 'pokja',
    name: '3. Tiga anggota Pokja menyetujui paket (Flow 3)',
    shortName: 'Approval & Persiapan Pokja',
    runner: 'flow1-6',
    to: 3,
  },
  {
    value: 'flow4',
    order: 4,
    actor: 'provider',
    name: '4. Penyedia menerima paket (Flow 4)',
    shortName: 'Penerimaan Paket (Penyedia)',
    runner: 'flow1-6',
    to: 4,
  },
  {
    value: 'flow5',
    order: 5,
    actor: 'pokja/provider',
    name: '5. Pemberian Penjelasan (Flow 5 / Stage 1)',
    shortName: 'Pemberian Penjelasan',
    runner: 'flow1-6',
    to: 5,
    nineStage: 1,
  },
  {
    value: 'flow6',
    order: 6,
    actor: 'provider',
    name: '6. Upload Dokumen Penawaran (Flow 6 / Stage 2)',
    shortName: 'Upload Dokumen Penawaran',
    runner: 'flow1-6',
    to: 6,
    nineStage: 2,
  },
  {
    value: 'stage3',
    order: 7,
    actor: 'pokja',
    name: '7. Evaluasi Administrasi, Kualifikasi, Teknis & Harga (Stage 3)',
    shortName: 'Evaluasi Administrasi/Teknis/Harga',
    runner: 'stages1-9',
    toStage: 3,
  },
  {
    value: 'stage4',
    order: 8,
    actor: 'pokja',
    name: '8. Pembuktian Kualifikasi (Stage 4)',
    shortName: 'Pembuktian Kualifikasi',
    runner: 'stages1-9',
    toStage: 4,
  },
  {
    value: 'stage5',
    order: 9,
    actor: 'pokja',
    name: '9. Klarifikasi & Negosiasi Teknis dan Harga (Stage 5)',
    shortName: 'Negosiasi',
    runner: 'stages1-9',
    toStage: 5,
  },
  {
    value: 'stage6',
    order: 10,
    actor: 'pokja',
    name: '10. Penetapan Pemenang (Stage 6)',
    shortName: 'Penetapan Pemenang',
    runner: 'stages1-9',
    toStage: 6,
  },
  {
    value: 'stage7',
    order: 11,
    actor: 'pokja',
    name: '11. Pengumuman Pemenang (Stage 7)',
    shortName: 'Pengumuman Pemenang',
    runner: 'stages1-9',
    toStage: 7,
  },
  {
    value: 'stage8',
    order: 12,
    actor: 'ppk',
    name: '12. Surat Penunjukan Penyedia / SPPBJ (Stage 8)',
    shortName: 'Penerbitan SPPBJ',
    runner: 'stages1-9',
    toStage: 8,
  },
  {
    value: 'stage9',
    order: 13,
    actor: 'ppk/provider',
    name: '13. Penandatanganan Kontrak / E-Kontrak (Stage 9 — Full E2E)',
    shortName: 'E-Kontrak & Pembayaran',
    runner: 'stages1-9',
    toStage: 9,
  },
];

const PL_PP_STAGES = [
  {
    value: 'assign',
    order: 1,
    actor: 'ppk',
    name: '1. Penugasan PP oleh PPK',
    shortName: 'Penugasan PP',
    runner: 'spec',
    spec: 'spse/tests/e2e/oap-assign-procurement-officer.spec.js',
    extraEnv: { SPSE_OAP_PP_ASSIGN: 'true' },
  },
  {
    value: 'prepare',
    order: 2,
    actor: 'pp',
    name: '2. Persiapan & Pengumuman Paket oleh PP',
    shortName: 'Persiapan Paket (PP)',
    runner: 'spec',
    spec: 'spse/tests/e2e/oap-pp-prepare.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'accept',
    order: 3,
    actor: 'provider',
    name: '3. Penerimaan Paket (Penyedia)',
    shortName: 'Penerimaan Paket',
    runner: 'spec',
    spec: 'spse/tests/e2e/accept-non-tender-provider.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'explanation',
    order: 4,
    actor: 'pp/provider',
    name: '4. Pemberian Penjelasan',
    shortName: 'Pemberian Penjelasan',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow5-explanation.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'qualification',
    order: 5,
    actor: 'provider',
    name: '5. Kualifikasi (Penyedia)',
    shortName: 'Kualifikasi',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow6-qualification.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'offer',
    order: 6,
    actor: 'provider',
    name: '6. Penawaran (Penyedia)',
    shortName: 'Penawaran',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow6-offer.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'eval-schedule',
    order: 7,
    actor: 'pp',
    name: '7. Jadwal Evaluasi',
    shortName: 'Jadwal Evaluasi',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow7-evaluation-schedule.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'proof',
    order: 8,
    actor: 'pp',
    name: '8. Pembuktian Kualifikasi',
    shortName: 'Pembuktian Kualifikasi',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow7-proof-qualification.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'negotiation',
    order: 9,
    actor: 'pp',
    name: '9. Negosiasi',
    shortName: 'Negosiasi',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow8-negotiation.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'winner',
    order: 10,
    actor: 'pp',
    name: '10. Penetapan Pemenang oleh PP',
    shortName: 'Penetapan Pemenang',
    runner: 'spec',
    spec: 'spse/tests/e2e/oap-pp-set-winner.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'announcement-schedule',
    order: 11,
    actor: 'pp',
    name: '11. Jadwal Pengumuman Pemenang',
    shortName: 'Jadwal Pengumuman Pemenang',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow10-winner-announcement-schedule.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'sppbj',
    order: 12,
    actor: 'ppk',
    name: '12. Penerbitan SPPBJ',
    shortName: 'Penerbitan SPPBJ',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow10-sppbj.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
  {
    value: 'econtract',
    order: 13,
    actor: 'ppk/provider',
    name: '13. E-Kontrak, SSKK, SPP & Pembayaran',
    shortName: 'E-Kontrak & Pembayaran',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow11-14-econtract-combined.spec.js',
    extraEnv: { SPSE_OAP_PP_E2E: 'true' },
  },
];

const PENGADAAN_LANGSUNG_STAGES = [
  {
    value: 'create',
    order: 1,
    actor: 'ppk',
    name: '1. Buat Draft Paket (PPK)',
    shortName: 'Buat Draft Paket',
    runner: 'spec',
    spec: 'spse/tests/e2e/create-non-tender-pp.spec.js',
  },
  {
    value: 'setup',
    order: 2,
    actor: 'pp',
    name: '2. Persiapan Jadwal oleh PP',
    shortName: 'Persiapan Jadwal PP',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow2-procurement-officer-setup.spec.js',
  },
  {
    value: 'configure',
    order: 3,
    actor: 'pp',
    name: '3. Lengkapi Konfigurasi Draft oleh PP',
    shortName: 'Konfigurasi Draft PP',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow3-procurement-officer-configure.spec.js',
  },
  {
    value: 'sskk',
    order: 4,
    actor: 'ppk',
    name: '4. E-Kontrak — SSKK',
    shortName: 'E-Kontrak SSKK',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow12-econtract-sskk.spec.js',
  },
  {
    value: 'spp',
    order: 5,
    actor: 'ppk',
    name: '5. E-Kontrak — SPP',
    shortName: 'E-Kontrak SPP',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow13-econtract-spp.spec.js',
  },
  {
    value: 'payment',
    order: 6,
    actor: 'provider',
    name: '6. E-Kontrak — Pembayaran',
    shortName: 'E-Kontrak Pembayaran',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow14-econtract-payment.spec.js',
  },
  {
    value: 'status',
    order: 7,
    actor: 'ppk',
    name: '7. E-Kontrak — Status Akhir',
    shortName: 'E-Kontrak Status Akhir',
    runner: 'spec',
    spec: 'spse/tests/e2e/flow15-econtract-status.spec.js',
  },
];

export const SPSE_STAGES_BY_METHOD = {
  'pl-pokja': PL_POKJA_STAGES,
  'pl-pp': PL_PP_STAGES,
  'pengadaan-langsung': PENGADAAN_LANGSUNG_STAGES,
  'cirebon-dishub': buildTenderStages('cirebon-dishub'),
  'cirebon-barang-1file': buildTenderStages('cirebon-barang-1file'),
  'cirebon-pasca-2file': buildTenderStages('cirebon-pasca-2file'),
  'cirebon-pasca-1tahap': buildTenderStages('cirebon-pasca-1tahap'),
  'cirebon-pasca-2tahap': buildTenderStages('cirebon-pasca-2tahap'),
  'cirebon-pra-1file': buildTenderStages('cirebon-pra-1file'),
  'cirebon-pra-1tahap': buildTenderStages('cirebon-pra-1tahap'),
  'cirebon-2tahap': buildTenderStages('cirebon-2tahap', TENDER_STAGE_DEFS_2TAHAP),
  'cirebon-seleksi-2file': buildTenderStages('cirebon-seleksi-2file', TENDER_STAGE_DEFS_SELEKSI_2FILE),
  legacy: buildTenderStages('legacy'),
};

export function findPackageTypeForMethod(method) {
  for (const [packageType, methods] of Object.entries(SPSE_METHODS_BY_TYPE)) {
    if (methods.some((item) => item.value === method)) {
      return packageType;
    }
  }
  return null;
}

export function findMethodMeta(method) {
  for (const methods of Object.values(SPSE_METHODS_BY_TYPE)) {
    const found = methods.find((item) => item.value === method);
    if (found) return found;
  }
  return null;
}

export const SPSE_PRESETS_BY_METHOD = Object.freeze({
  'pl-pokja': Object.freeze([
    {
      label: 'Flow 1 saja (Buat Paket)',
      targetStage: 'flow1',
    },
    {
      label: 's.d. Flow 2 (UKPBJ)',
      targetStage: 'flow2',
    },
    {
      label: 's.d. Flow 4 (Diterima Penyedia)',
      targetStage: 'flow4',
    },
    {
      label: 's.d. Flow 6 (Upload Penawaran)',
      targetStage: 'flow6',
    },
    {
      label: 'Full s.d. E-Kontrak',
      targetStage: 'stage9',
    },
  ]),
});

export function getSpseCatalog() {
  return {
    packageTypes: SPSE_PACKAGE_TYPES,
    methodsByType: SPSE_METHODS_BY_TYPE,
    stagesByMethod: SPSE_STAGES_BY_METHOD,
    presetsByMethod: SPSE_PRESETS_BY_METHOD,
    defaults: {
      uiMode: process.env.SPSE_UI_MODE || 'new',
      sessionId: process.env.SPSE_TRAINING_SESSION_ID || '30',
      headed: false,
      preflight: false,
      econtractCombined: process.env.SPSE_ECONTRACT_COMBINED === 'true',
    },
  };
}

export function createAutoManifestPath(repoRoot, method) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const shortId = crypto.randomBytes(3).toString('hex');
  return path.resolve(
    repoRoot,
    'packages/web-automation/spse/runtime/packages',
    `cli-${method}-${timestamp}-${shortId}.json`
  );
}

export function parseCustomEnvText(text = '') {
  const parsed = {};
  const lines = String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  for (const line of lines) {
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      throw new Error(`Format ENV override tidak valid: "${line}". Gunakan KEY=VALUE.`);
    }
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (!/^[A-Z_][A-Z0-9_]*$/i.test(key)) {
      throw new Error(`Nama variabel ENV tidak valid: "${key}".`);
    }
    parsed[key] = value;
  }
  return parsed;
}

export function normalizeOverrides({
  packageType,
  method,
  providerName = '',
  hpsValue = '',
  rupId = '',
  rupSatker = '',
  rupJenisPengadaan = '',
  packageName = '',
  envFile = '',
  sessionId = '',
  manifestPath = '',
  econtractCombined = false,
  customEnv = {},
  overrides = {},
}) {
  const normalized = { ...overrides };
  const cleanProvider = String(providerName || '').trim();
  const cleanHps = String(hpsValue || '').trim();
  const cleanRup = String(rupId || '').trim();
  const cleanSatker = String(rupSatker || '').trim();
  const cleanJenis = String(rupJenisPengadaan || '').trim();
  const cleanPackageName = String(packageName || '').trim();
  const cleanEnvFile = String(envFile || '').trim();
  const cleanSession = String(sessionId || '').trim();
  const cleanManifest = String(manifestPath || '').trim();

  if (cleanHps && !/^\d+$/.test(cleanHps)) {
    throw new Error('Jumlah HPS harus berupa angka saja tanpa titik/koma (contoh: 300000000).');
  }

  if (cleanProvider) {
    normalized.SPSE_PROVIDER_DISPLAY_NAME = cleanProvider;
    normalized.SPSE_FLOW3_PROVIDER_QUERY = cleanProvider;
    if (packageType === 'tender') {
      normalized.SPSE_TENDER_PROVIDER_DISPLAY_NAME = cleanProvider;
    }
  }

  if (cleanHps) {
    normalized.SPSE_HPS_VALUE = cleanHps;
  }

  if (cleanRup) {
    normalized.SPSE_RUP_ID = cleanRup;
    if (packageType === 'tender') {
      normalized.SPSE_TENDER_RUP_ID = cleanRup;
    }
  }

  if (cleanSatker) {
    if (packageType === 'tender') {
      normalized.SPSE_TENDER_SATKER = cleanSatker;
    } else {
      normalized.SPSE_RUP_SATKER = cleanSatker;
    }
  }

  if (cleanJenis && packageType !== 'tender') {
    normalized.SPSE_JENIS_PENGADAAN = cleanJenis;
  }

  if (method === 'pl-pokja' && (cleanRup || cleanHps)) {
    normalized.SPSE_MINIMUM_PAGU = '0';
  }

  if (cleanPackageName) {
    if (packageType === 'tender') {
      normalized.SPSE_TENDER_PACKAGE_NAME = cleanPackageName;
    } else {
      normalized.SPSE_PACKAGE_NAME = cleanPackageName;
    }
  }

  if (cleanEnvFile) {
    normalized.SPSE_ENV_FILE = cleanEnvFile;
  }

  if (cleanSession) {
    normalized.SPSE_TRAINING_SESSION_ID = cleanSession;
  }

  if (cleanManifest) {
    normalized.SPSE_PACKAGE_MANIFEST = cleanManifest;
  }

  if (econtractCombined && method === 'pl-pokja') {
    normalized.SPSE_ECONTRACT_COMBINED = 'true';
  }

  for (const [key, value] of Object.entries(customEnv || {})) {
    if (value !== undefined && value !== null && String(value) !== '') {
      normalized[key] = String(value);
    }
  }

  return normalized;
}

export function buildPlanWarnings({
  packageType,
  method,
  stage,
  fromStage,
  overrides,
  manifestPath,
}) {
  const warnings = [];
  const hpsNum = Number(overrides.SPSE_HPS_VALUE || 0);
  if (method === 'pl-pokja' && hpsNum > 0 && hpsNum <= 1_000_000_000) {
    warnings.push(
      `Perhatian: HPS Rp ${hpsNum.toLocaleString('id-ID')} berada di batas/bawah Rp 1.000.000.000. `
      + 'Pada aturan SPSE, delegasi ke UKPBJ/Pokja (pl-pokja) umumnya mensyaratkan HPS > Rp 1.000.000.000 '
      + '(di bawah/tepat batas akan diarahkan ke Pejabat Pengadaan / pl-pp).'
    );
  }

  if (method === 'pl-pokja' && stage.runner === 'stages1-9' && !manifestPath && !fromStage) {
    warnings.push(
      'Rencana otomatis merangkai Flow 1–4 terlebih dahulu lalu melanjutkan Stages 1–'
      + `${stage.toStage} memakai satu file manifest yang sama.`
    );
  }

  if (packageType === 'tender' && stage.runner === 'tender' && stage.order > 1 && !fromStage) {
    warnings.push(
      `Tender dijalankan berurutan per tahap (1 → ${stage.order}) memakai runner --stage yang sudah ada `
      + 'agar aman tanpa mengubah run-spse-tender.mjs.'
    );
  }

  if (overrides.SPSE_TENDER_PROVIDER_DISPLAY_NAME) {
    warnings.push(
      'Nama penyedia dikirim ke SPSE_PROVIDER_DISPLAY_NAME dan SPSE_TENDER_PROVIDER_DISPLAY_NAME.'
    );
  }

  return warnings;
}

function buildStepEnv(baseEnv, stageEnv = {}) {
  return {
    ...baseEnv,
    ...stageEnv,
  };
}

function resolveStageSlice(stageList, fromStageValue, targetStage) {
  const targetIndex = stageList.findIndex((item) => item.value === targetStage.value);
  if (targetIndex < 0) {
    throw new Error(`Tahap target tidak ditemukan: ${targetStage.value}`);
  }
  if (!fromStageValue) {
    return stageList.slice(0, targetIndex + 1);
  }
  const fromIndex = stageList.findIndex((item) => item.value === fromStageValue);
  if (fromIndex < 0) {
    throw new Error(`Tahap awal tidak ditemukan: ${fromStageValue}`);
  }
  if (fromIndex > targetIndex) {
    throw new Error('Tahap awal tidak boleh lebih besar dari tahap target.');
  }
  return stageList.slice(fromIndex, targetIndex + 1);
}

export function buildExecutionPlan({
  packageType: inputPackageType,
  method,
  stage: inputStage,
  stageValue,
  fromStage = '',
  uiMode = 'new',
  headed = false,
  preflight = false,
  overrides = {},
  manifestPath = '',
  sessionId = '',
  repoRoot = process.cwd(),
}) {
  const packageType = inputPackageType || findPackageTypeForMethod(method);
  if (!packageType) {
    throw new Error(`Metode tidak dikenal: ${method}`);
  }
  const stageList = SPSE_STAGES_BY_METHOD[method];
  if (!stageList) {
    throw new Error(`Daftar tahap tidak tersedia untuk metode: ${method}`);
  }
  const stage = inputStage || stageList.find((item) => item.value === stageValue);
  if (!stage) {
    throw new Error(`Tahap tidak dikenal untuk metode ${method}: ${stageValue || '(kosong)'}`);
  }

  const effectiveManifestInput = String(manifestPath || overrides.SPSE_PACKAGE_MANIFEST || '').trim();
  const effectiveSession = String(sessionId || overrides.SPSE_TRAINING_SESSION_ID || '').trim();

  const baseEnv = {
    SPSE_UI_MODE: uiMode,
    ...overrides,
  };
  if (effectiveSession) {
    baseEnv.SPSE_TRAINING_SESSION_ID = effectiveSession;
  }

  const steps = [];
  let resolvedManifestPath = effectiveManifestInput;

  if (method === 'pl-pokja') {
    const usesAutoManifest = !effectiveManifestInput && !preflight;
    if (usesAutoManifest) {
      resolvedManifestPath = createAutoManifestPath(repoRoot, method);
    }
    if (resolvedManifestPath) {
      baseEnv.SPSE_PACKAGE_MANIFEST = resolvedManifestPath;
    }

    if (preflight) {
      const targetArgs = stage.runner === 'stages1-9'
        ? [
          'run',
          'test:stages1-9',
          '--workspace=packages/web-automation',
          '--',
          '--preflight',
          '--to-stage',
          String(stage.toStage),
        ]
        : [
          'run',
          'test:flow1-6',
          '--workspace=packages/web-automation',
          '--',
          '--preflight',
          '--to',
          String(stage.to),
        ];
      if (effectiveSession) {
        targetArgs.push('--session', effectiveSession);
      }
      if (resolvedManifestPath) {
        targetArgs.push('--manifest', resolvedManifestPath);
      }
      steps.push({
        id: 'preflight',
        label: `Preflight ${stage.shortName}`,
        actor: 'system',
        command: 'npm',
        args: targetArgs,
        env: buildStepEnv(baseEnv),
      });
    } else if (stage.runner === 'flow1-6') {
      const manifestInfo = (!fromStage && effectiveManifestInput)
        ? readManifestInfoSafe(effectiveManifestInput)
        : null;
      const detectedStatus = manifestInfo?.status || null;
      const progress = manifestInfo ? describeManifestProgress(manifestInfo, method) : null;

      if (!fromStage && manifestInfo && detectedStatus) {
        if (progress?.isComplete) {
          throw new Error('Manifest sudah selesai penuh (FLOW11_CONTRACT_SIGNED). Tidak ada tahap yang perlu dijalankan.');
        }
        const detectedFlow = PL_POKJA_NEXT_FLOW_BY_STATUS[detectedStatus];
        if (!detectedFlow) {
          throw new Error(
            `Manifest sudah berstatus ${detectedStatus} (melewati Flow 6). Pilih target Tahap 7–13 (Evaluasi s.d. E-Kontrak).`
          );
        }
      }

      const fromFlow = fromStage
        ? (stageList.find((item) => item.value === fromStage)?.to || 1)
        : (detectedStatus ? (PL_POKJA_NEXT_FLOW_BY_STATUS[detectedStatus] || 1) : 1);
      if (fromFlow > stage.to) {
        throw new Error(
          detectedStatus
            ? `Manifest sudah berstatus ${detectedStatus} (melewati Flow ${stage.to}). Pilih target tahap yang lebih lanjut.`
            : 'Tahap awal tidak boleh lebih besar dari tahap target.'
        );
      }
      if (fromFlow > 1 && !effectiveManifestInput) {
        throw new Error('Manifest wajib diisi jika mulai dari Flow 2–6.');
      }
      const args = [
        'run',
        'test:flow1-6',
        '--workspace=packages/web-automation',
        '--',
        '--from',
        String(fromFlow),
        '--to',
        String(stage.to),
      ];
      if (resolvedManifestPath) {
        args.push('--manifest', resolvedManifestPath);
      }
      if (effectiveSession) {
        args.push('--session', effectiveSession);
      }
      if (headed) args.push('--headed');
      steps.push({
        id: `flow${fromFlow}-${stage.to}`,
        label: fromFlow === stage.to
          ? `Flow ${stage.to}: ${stage.shortName}`
          : `Flow ${fromFlow}–${stage.to}: s.d. ${stage.shortName}`,
        actor: stage.actor,
        command: 'npm',
        args,
        env: buildStepEnv(baseEnv),
      });
    } else if (stage.runner === 'stages1-9') {
      const fromItem = fromStage
        ? stageList.find((item) => item.value === fromStage)
        : null;
      if (fromStage && !fromItem) {
        throw new Error(`Tahap awal tidak ditemukan: ${fromStage}`);
      }

      const manifestInfo = (!fromStage && effectiveManifestInput)
        ? readManifestInfoSafe(effectiveManifestInput)
        : null;
      const detectedStatus = manifestInfo?.status || null;
      const detectedNextFlow = detectedStatus ? (PL_POKJA_NEXT_FLOW_BY_STATUS[detectedStatus] || null) : null;
      const progress = manifestInfo ? describeManifestProgress(manifestInfo, method) : null;

      if (!fromStage && progress?.isComplete) {
        throw new Error('Manifest sudah selesai penuh (FLOW11_CONTRACT_SIGNED). Tidak ada tahap yang perlu dijalankan.');
      }

      let flowStepStart = null;
      if (!effectiveManifestInput) {
        // Fresh 1x command: jalankan Flow 1-4 dulu, lalu handoff manifest ke Stages 1-N.
        flowStepStart = 1;
      } else if (fromItem?.to && fromItem.to <= 4) {
        flowStepStart = fromItem.to;
      } else if (detectedNextFlow && detectedNextFlow <= 4) {
        // Manifest existing masih di Flow 1–3: lengkapi Flow yang tersisa s.d. Flow 4 dulu.
        flowStepStart = detectedNextFlow;
      }

      if (flowStepStart !== null) {
        const flowArgs = [
          'run',
          'test:flow1-6',
          '--workspace=packages/web-automation',
          '--',
          '--from',
          String(flowStepStart),
          '--to',
          '4',
          '--manifest',
          resolvedManifestPath,
        ];
        if (effectiveSession) flowArgs.push('--session', effectiveSession);
        if (headed) flowArgs.push('--headed');
        steps.push({
          id: `flow${flowStepStart}-4`,
          label: flowStepStart === 4
            ? 'Flow 4: Penyedia menerima paket'
            : `Flow ${flowStepStart}–4: Lengkapi paket s.d. Penyedia menerima paket`,
          actor: 'ppk/kuppbj/pokja/provider',
          command: 'npm',
          args: flowArgs,
          env: buildStepEnv(baseEnv),
        });
      }

      const startNineStage = (() => {
        if (fromItem) {
          if (fromItem.to && fromItem.to <= 4) return 1;
          return fromItem.toStage || fromItem.nineStage || 1;
        }
        return resolvePlPokjaNextNineStage(manifestInfo);
      })();

      if (!startNineStage) {
        throw new Error('Manifest sudah selesai penuh (FLOW11_CONTRACT_SIGNED).');
      }

      if (startNineStage > stage.toStage) {
        throw new Error(
          detectedStatus
            ? `Manifest sudah berstatus ${detectedStatus} (melewati target ${stage.shortName}). Pilih tahap yang lebih lanjut.`
            : 'Tahap awal tidak boleh lebih besar dari tahap target.'
        );
      }

      const stageArgs = [
        'run',
        'test:stages1-9',
        '--workspace=packages/web-automation',
        '--',
        '--from-stage',
        String(startNineStage),
        '--to-stage',
        String(stage.toStage),
        '--manifest',
        resolvedManifestPath,
      ];
      if (effectiveSession) stageArgs.push('--session', effectiveSession);
      if (headed) stageArgs.push('--headed');
      steps.push({
        id: `stages${startNineStage}-${stage.toStage}`,
        label: `Tahap ${startNineStage}–${stage.toStage}: s.d. ${stage.shortName}`,
        actor: stage.actor,
        command: 'npm',
        args: stageArgs,
        env: buildStepEnv(baseEnv),
      });
    }
  } else if (stage.runner === 'spec') {
    const selectedStages = resolveStageSlice(stageList, fromStage, stage);
    for (const item of selectedStages) {
      const args = ['run', 'test:spse', '--', item.spec, '--workers=1', '--retries=0'];
      if (headed) args.push('--headed');
      steps.push({
        id: item.value,
        label: item.name,
        actor: item.actor,
        command: 'npm',
        args,
        env: buildStepEnv(baseEnv, item.extraEnv),
      });
    }
  } else if (stage.runner === 'tender') {
    const runnableStages = stageList.filter((item) => item.runner === 'tender');
    if (preflight) {
      steps.push({
        id: 'preflight',
        label: `Preflight Tender (${stage.scenario})`,
        actor: 'system',
        command: 'npm',
        args: ['run', 'test:tender', '--workspace=packages/web-automation', '--', '--preflight'],
        env: buildStepEnv(baseEnv, { SPSE_TENDER_SCENARIO: stage.scenario }),
      });
    } else {
      const selectedStages = resolveStageSlice(runnableStages, fromStage, stage);
      for (const item of selectedStages) {
        const args = ['run', 'test:tender', '--workspace=packages/web-automation', '--', '--stage', item.stage];
        if (headed) args.push('--headed');
        steps.push({
          id: item.stage,
          label: item.name,
          actor: item.actor,
          command: 'npm',
          args,
          env: buildStepEnv(baseEnv, { SPSE_TENDER_SCENARIO: item.scenario }),
        });
      }
    }
  } else if (stage.runner === 'tender-resume') {
    const args = ['run', 'test:tender', '--workspace=packages/web-automation', '--', '--resume'];
    if (headed) args.push('--headed');
    steps.push({
      id: 'resume',
      label: `Resume Tender (${stage.scenario})`,
      actor: 'auto',
      command: 'npm',
      args,
      env: buildStepEnv(baseEnv, { SPSE_TENDER_SCENARIO: stage.scenario }),
    });
  } else {
    throw new Error(`Runner tidak dikenal untuk metode ${method}: ${stage.runner}`);
  }

  const firstStep = steps[0];
  const warnings = buildPlanWarnings({
    packageType,
    method,
    stage,
    fromStage,
    overrides: baseEnv,
    manifestPath: effectiveManifestInput,
  });

  return {
    packageType,
    method,
    targetStage: stage.value,
    targetStageName: stage.name,
    fromStage: fromStage || null,
    uiMode,
    headed: Boolean(headed),
    preflight: Boolean(preflight),
    manifestPath: resolvedManifestPath || null,
    sessionId: effectiveSession || null,
    warnings,
    steps,
    // Field kompatibilitas untuk caller yang membaca single command
    command: firstStep.command,
    args: firstStep.args,
    env: firstStep.env,
  };
}

export function formatStepCommand(step) {
  return `${step.command} ${step.args.join(' ')}`;
}

export function buildResumeHint(plan, failedStepIndex = 0) {
  const step = plan.steps[failedStepIndex];
  if (!step) return null;
  const manifestNote = plan.manifestPath
    ? `SPSE_PACKAGE_MANIFEST='${plan.manifestPath}' `
    : '';
  const scenarioNote = step.env?.SPSE_TENDER_SCENARIO
    ? `SPSE_TENDER_SCENARIO='${step.env.SPSE_TENDER_SCENARIO}' `
    : '';
  const envFileNote = step.env?.SPSE_ENV_FILE
    ? `SPSE_ENV_FILE='${step.env.SPSE_ENV_FILE}' `
    : '';

  if (plan.packageType === 'tender') {
    return `${envFileNote}${scenarioNote}npm run flow:tender:resume`;
  }
  return `${envFileNote}${manifestNote}${formatStepCommand(step)}`;
}
