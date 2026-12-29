const stageDefinitions = [
  {
    number: 1,
    key: 'explanation',
    name: 'Pemberian Penjelasan',
    flowNumber: 5,
  },
  {
    number: 2,
    key: 'offerUpload',
    name: 'Upload Dokumen Penawaran',
    flowNumber: 6,
  },
  {
    number: 3,
    key: 'evaluation',
    name: 'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
    flowNumber: 7,
  },
  {
    number: 4,
    key: 'qualificationProof',
    name: 'Pembuktian Kualifikasi',
    flowNumber: 7,
  },
  {
    number: 5,
    key: 'negotiation',
    name: 'Klarifikasi dan Negosiasi Teknis dan Harga',
    flowNumber: 8,
  },
  {
    number: 6,
    key: 'winnerDetermination',
    name: 'Penetapan Pemenang',
    flowNumber: 9,
  },
  {
    number: 7,
    key: 'winnerAnnouncement',
    name: 'Pengumuman Pemenang',
    flowNumber: 10,
    startsAfterStageKey: 'winnerDetermination',
  },
  {
    number: 8,
    key: 'sppbj',
    name: 'Surat Penunjukan Penyedia Barang/Jasa',
    flowNumber: 10,
  },
  {
    number: 9,
    key: 'contractSigning',
    name: 'Penandatanganan Kontrak',
    flowNumber: 11,
  },
];

export const PROCUREMENT_SCHEDULE_STAGES = Object.freeze(
  stageDefinitions.map((stage) => Object.freeze({ ...stage }))
);

const stagesByKey = new Map(
  PROCUREMENT_SCHEDULE_STAGES.map((stage) => [stage.key, stage])
);

const stagesByFlow = new Map();
for (const stage of PROCUREMENT_SCHEDULE_STAGES) {
  const flowStages = stagesByFlow.get(stage.flowNumber) || [];
  flowStages.push(stage);
  stagesByFlow.set(stage.flowNumber, flowStages);
}
for (const [flowNumber, stages] of stagesByFlow.entries()) {
  stagesByFlow.set(flowNumber, Object.freeze([...stages]));
}

function normalizeFlowNumber(flowNumber) {
  const normalized = Number(flowNumber);
  if (!Number.isInteger(normalized)) {
    throw new Error(`Nomor flow tidak valid: ${flowNumber}`);
  }
  return normalized;
}

export function getProcurementScheduleStage(stageKey) {
  const stage = stagesByKey.get(stageKey);
  if (!stage) {
    throw new Error(`Tahap jadwal pengadaan tidak dikenal: ${stageKey}`);
  }
  return stage;
}

export function getFlowScheduleStages(flowNumber) {
  const normalizedFlowNumber = normalizeFlowNumber(flowNumber);
  const stages = stagesByFlow.get(normalizedFlowNumber);
  if (!stages) {
    throw new Error(
      `Flow ${normalizedFlowNumber} belum memiliki pemetaan tahap jadwal.`
    );
  }
  return stages;
}

export function getFlowScheduleStage(flowNumber, stageKey) {
  const stage = getProcurementScheduleStage(stageKey);
  const normalizedFlowNumber = normalizeFlowNumber(flowNumber);
  if (stage.flowNumber !== normalizedFlowNumber) {
    throw new Error(
      `Tahap ${stage.name} dimiliki Flow ${stage.flowNumber}, `
      + `bukan Flow ${normalizedFlowNumber}.`
    );
  }
  return stage;
}
