import fs from 'node:fs';
import path from 'node:path';
import { TENDER_SCENARIO } from '../fixtures/data/tender-workflow.data.js';
import { oapTenderAccount, tenderAccountSource } from './accounts.js';

// SiRUP terumumkan adalah input: akun PA/KPA tidak termasuk akun SPSE ini.
export const STAGES = [
  {
    id: 'ppk',
    actor: 'ppk',
    title: 'Inisiasi paket, HPS/KBKI dan DPP'
  },
  {
    id: 'assignment',
    actor: 'kuppbj',
    title: 'Reviu DPP dan penugasan tiga Pokja'
  },
  {
    id: 'preparation',
    actor: 'pokja1',
    title: 'Reviu, parameter, kualifikasi, Dokmil dan jadwal'
  },
  {
    id: 'approval1',
    actor: 'pokja1',
    title: 'Persetujuan Pokja 1'
  },
  {
    id: 'approval2',
    actor: 'pokja2',
    title: 'Persetujuan Pokja 2'
  },
  {
    id: 'approval3',
    actor: 'pokja3',
    title: 'Persetujuan Pokja 3'
  },
  {
    id: 'announcement',
    actor: 'pokja1',
    title: 'Verifikasi kuorum dan pengumuman Tender'
  },
  {
    id: 'registration',
    actor: 'provider',
    title: 'Pendaftaran penyedia dan persetujuan Pakta Integritas'
  },
  {
    id: 'clarification',
    actor: 'pokja1',
    title: 'Pemberian penjelasan'
  },
  {
    id: 'qualificationSubmission1',
    actor: 'provider',
    title: 'Pengiriman Data Kualifikasi penyedia 1'
  },
  {
    id: 'qualificationSubmission2',
    actor: 'provider2',
    title: 'Pengiriman Data Kualifikasi penyedia 2'
  },
  {
    id: 'qualificationSubmission3',
    actor: 'provider3',
    title: 'Pengiriman Data Kualifikasi penyedia 3'
  },
  {
    id: 'offer1',
    actor: 'provider',
    title: 'Pemasukan penawaran SPSE penyedia 1'
  },
  {
    id: 'offer2',
    actor: 'provider2',
    title: 'Pemasukan penawaran SPSE penyedia 2'
  },
  {
    id: 'offer3',
    actor: 'provider3',
    title: 'Pemasukan penawaran SPSE penyedia 3'
  },
  {
    id: 'opening',
    actor: 'pokja1',
    title: 'Pembukaan penawaran'
  },
  {
    id: 'evaluation',
    actor: 'pokja1',
    title: 'Evaluasi penawaran dan sinkronisasi SIKaP'
  },
  {
    id: 'qualification',
    actor: 'pokja1',
    title: 'Pembuktian kualifikasi'
  },
  {
    id: 'winner',
    actor: 'pokja1',
    title: 'BAHP, penetapan dan pengumuman pemenang'
  },
  {
    id: 'objection',
    actor: 'pokja1',
    title: 'Penyelesaian masa sanggah'
  },
  {
    id: 'sppbj',
    actor: 'ppk',
    title: 'Penerbitan SPPBJ'
  },
  {
    id: 'contract',
    actor: 'ppk',
    title: 'E-Kontrak dan verifikasi tanda tangan'
  },
];

const COMMON_PRAPREPARATION_STAGES = [
  {
    id: 'ppk',
    actor: 'ppk',
    title: 'PPK Buat Paket'
  },
  {
    id: 'assignment',
    actor: 'kuppbj',
    title: 'Kepala UKPBJ Tetapkan Pokja'
  },
  {
    id: 'preparation',
    actor: 'pokja1',
    title: 'Pokja Persiapan Pemilihan'
  },
  {
    id: 'approval1',
    actor: 'pokja1',
    title: 'Pokja 1 Setujui Dokumen'
  },
  {
    id: 'approval2',
    actor: 'pokja2',
    title: 'Pokja 2 Setujui Dokumen'
  },
  {
    id: 'approval3',
    actor: 'pokja3',
    title: 'Pokja 3 Setujui Dokumen'
  },
  {
    id: 'announcement',
    actor: 'pokja1',
    title: 'Pokja Umumkan Prakualifikasi'
  },
  {
    id: 'registration',
    actor: 'provider',
    title: 'Penyedia Daftar Prakualifikasi & Download Dokumen'
  },
  {
    id: 'qualificationClarification',
    actor: 'pokja1',
    title: 'Penjelasan Dokumen Prakualifikasi',
    scheduleKey: 'qualificationClarification',
  },
  {
    id: 'qualificationSubmission1',
    actor: 'provider',
    title: 'Penyedia 1 Kirim Persyaratan Kualifikasi',
    scheduleKey: 'qualificationSubmission',
  },
  {
    id: 'qualificationSubmission2',
    actor: 'provider2',
    title: 'Penyedia 2 Kirim Persyaratan Kualifikasi',
    scheduleKey: 'qualificationSubmission',
  },
  {
    id: 'qualificationSubmission3',
    actor: 'provider3',
    title: 'Penyedia 3 Kirim Persyaratan Kualifikasi',
    scheduleKey: 'qualificationSubmission',
  },
  {
    id: 'qualificationEvaluation',
    actor: 'pokja1',
    title: 'Evaluasi Dokumen Kualifikasi',
    scheduleKey: 'qualificationEvaluation',
  },
  {
    id: 'qualificationProof',
    actor: 'pokja1',
    title: 'Pembuktian Kualifikasi',
    scheduleKey: 'qualificationProof',
  },
  {
    id: 'shortlist',
    actor: 'pokja1',
    title: 'Penetapan & Pengumuman Hasil Prakualifikasi',
    scheduleKey: 'shortlistDecision',
  },
  {
    id: 'prequalificationObjection',
    actor: 'pokja1',
    title: 'Penyelesaian Masa Sanggah Prakualifikasi',
    scheduleKey: 'prequalificationObjection',
  },
  {
    id: 'clarification',
    actor: 'pokja1',
    title: 'Pemberian Penjelasan',
    scheduleKey: 'clarification'
  },
  {
    id: 'offer1',
    actor: 'provider',
    title: 'Penyedia 1 Upload Penawaran',
    scheduleKey: 'offerFile1'
  },
  {
    id: 'offer2',
    actor: 'provider2',
    title: 'Penyedia 2 Upload Penawaran',
    scheduleKey: 'offerFile1'
  },
  {
    id: 'offer3',
    actor: 'provider3',
    title: 'Penyedia 3 Upload Penawaran',
    scheduleKey: 'offerFile1'
  },
];

export const STAGES_2TAHAP = [
  ...COMMON_PRAPREPARATION_STAGES,
  {
    id: 'opening',
    actor: 'pokja1',
    title: 'Pembukaan File I: Administrasi dan Teknis',
    scheduleKey: 'file1Evaluation'
  },
  {
    id: 'evaluation',
    actor: 'pokja1',
    title: 'Evaluasi File I, Penyetaraan & Pengumuman Teknis',
    scheduleKey: 'file1Evaluation',
  },
  {
    id: 'offerFile2_1',
    actor: 'provider',
    title: 'Penyedia 1 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerFile2',
  },
  {
    id: 'offerFile2_2',
    actor: 'provider2',
    title: 'Penyedia 2 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerFile2',
  },
  {
    id: 'offerFile2_3',
    actor: 'provider3',
    title: 'Penyedia 3 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerFile2',
  },
  {
    id: 'file2Evaluation',
    actor: 'pokja1',
    title: 'Pembukaan & Evaluasi File II: Harga',
    scheduleKey: 'file2Evaluation',
  },
  {
    id: 'winner',
    actor: 'pokja1',
    title: 'Penetapan & Pengumuman Pemenang',
    scheduleKey: 'winnerDecision'
  },
  {
    id: 'objection',
    actor: 'pokja1',
    title: 'Penyelesaian Masa Sanggah',
    scheduleKey: 'objection'
  },
  {
    id: 'sppbj',
    actor: 'ppk',
    title: 'PPK Terbitkan SPPBJ',
    scheduleKey: 'sppbj'
  },
  {
    id: 'contract',
    actor: 'ppk',
    title: 'PPK Simpan & Selesaikan e-Kontrak',
    scheduleKey: 'contract'
  },
];

export const STAGES_SELEKSI_2FILE = [
  ...COMMON_PRAPREPARATION_STAGES,
  {
    id: 'opening',
    actor: 'pokja1',
    title: 'Pembukaan File I: Administrasi dan Teknis',
    scheduleKey: 'file1Evaluation',
  },
  {
    id: 'evaluation',
    actor: 'pokja1',
    title: 'Evaluasi File I: Administrasi, Teknis & Nilai Teknis',
    scheduleKey: 'file1Evaluation',
  },
  {
    id: 'offerFile2_1',
    actor: 'provider',
    title: 'Penyedia 1 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerSubmission',
  },
  {
    id: 'offerFile2_2',
    actor: 'provider2',
    title: 'Penyedia 2 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerSubmission',
  },
  {
    id: 'offerFile2_3',
    actor: 'provider3',
    title: 'Penyedia 3 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerSubmission',
  },
  {
    id: 'file2Evaluation',
    actor: 'pokja1',
    title: 'Pembukaan & Evaluasi File II: Biaya & Kombinasi',
    scheduleKey: 'file2Evaluation',
  },
  {
    id: 'winner',
    actor: 'pokja1',
    title: 'Penetapan & Pengumuman Pemenang Seleksi',
    scheduleKey: 'winnerDecision'
  },
  {
    id: 'objection',
    actor: 'pokja1',
    title: 'Penyelesaian Masa Sanggah',
    scheduleKey: 'objection'
  },
  {
    id: 'negotiation',
    actor: 'pokja1',
    title: 'Klarifikasi dan Negosiasi Teknis dan Biaya',
    scheduleKey: 'negotiation',
  },
  {
    id: 'sppbj',
    actor: 'ppk',
    title: 'PPK Terbitkan SPPBJ',
    scheduleKey: 'sppbj'
  },
  {
    id: 'contract',
    actor: 'ppk',
    title: 'PPK Simpan & Selesaikan e-Kontrak',
    scheduleKey: 'contract'
  },
];

export const STAGES_PASCA_2FILE = [
  ...STAGES.slice(0, 12).map(stage => ({ ...stage })),
  {
    id: 'offer1',
    actor: 'provider',
    title: 'Penyedia 1 Upload Penawaran File I (Administrasi & Teknis)',
    scheduleKey: 'offerFile1',
  },
  {
    id: 'offer2',
    actor: 'provider2',
    title: 'Penyedia 2 Upload Penawaran File I (Administrasi & Teknis)',
    scheduleKey: 'offerFile1',
  },
  {
    id: 'offer3',
    actor: 'provider3',
    title: 'Penyedia 3 Upload Penawaran File I (Administrasi & Teknis)',
    scheduleKey: 'offerFile1',
  },
  {
    id: 'offerFile2_1',
    actor: 'provider',
    title: 'Penyedia 1 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerSubmission',
  },
  {
    id: 'offerFile2_2',
    actor: 'provider2',
    title: 'Penyedia 2 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerSubmission',
  },
  {
    id: 'offerFile2_3',
    actor: 'provider3',
    title: 'Penyedia 3 Upload Penawaran File II (Harga)',
    scheduleKey: 'offerSubmission',
  },
  {
    id: 'opening',
    actor: 'pokja1',
    title: 'Pembukaan penawaran File I (Administrasi, Kualifikasi & Teknis)',
    scheduleKey: 'file1Evaluation',
  },
  {
    id: 'evaluation',
    actor: 'pokja1',
    title: 'Evaluasi File I & pengumuman lulus administrasi/teknis',
    scheduleKey: 'file1Evaluation',
  },
  {
    id: 'file2Evaluation',
    actor: 'pokja1',
    title: 'Pembukaan & evaluasi File II (Harga)',
    scheduleKey: 'file2Evaluation',
  },
  {
    id: 'qualification',
    actor: 'pokja1',
    title: 'Pembuktian kualifikasi',
    scheduleKey: 'qualification',
  },
  {
    id: 'winner',
    actor: 'pokja1',
    title: 'BAHP, penetapan dan pengumuman pemenang',
    scheduleKey: 'winnerDecision',
  },
  {
    id: 'objection',
    actor: 'pokja1',
    title: 'Penyelesaian masa sanggah',
    scheduleKey: 'objection',
  },
  {
    id: 'sppbj',
    actor: 'ppk',
    title: 'Penerbitan SPPBJ',
    scheduleKey: 'sppbj',
  },
  {
    id: 'contract',
    actor: 'ppk',
    title: 'E-Kontrak dan verifikasi tanda tangan',
    scheduleKey: 'contract',
  },
];

export const STAGES_PRA_2FILE = STAGES_SELEKSI_2FILE
  .filter(stage => stage.id !== 'negotiation')
  .map(stage => ({ ...stage }));

export function stagesForScenario(scenarioOrKey = process.env.SPSE_TENDER_SCENARIO) {
  const key = typeof scenarioOrKey === 'string'
    ? scenarioOrKey
    : (scenarioOrKey?.scenarioKey || scenarioOrKey?.id || process.env.SPSE_TENDER_SCENARIO || '');
  if (key === 'cirebon-2tahap' || key === 'cirebon-2tahap-shelter-pmks') return STAGES_2TAHAP;
  if (key === 'cirebon-seleksi-2file') return STAGES_SELEKSI_2FILE;
  if (key === 'cirebon-pasca-2file') return STAGES_PASCA_2FILE;
  if (key === 'cirebon-pra-1file') return STAGES_PRA_2FILE;
  return STAGES;
}

export const ACCOUNT_NAMES = TENDER_SCENARIO.accounts;

export function accountFor(actor, environment = process.env) {
  if (tenderAccountSource(environment) === 'oap') return oapTenderAccount(actor, environment);
  const accountKey = /^provider[23]$/.test(actor)
    ? `SPSE_TENDER_PROVIDER_${actor.slice(-1)}`
    : `SPSE_TENDER_${actor.toUpperCase()}`;
  const username = environment[`${accountKey}_USERNAME`]
    || ACCOUNT_NAMES[actor];
  const password = environment[`${accountKey}_PASSWORD`]
    || (actor === 'provider' ? undefined : environment.SPSE_TENDER_PASSWORD);
  if (!username || !password) throw new Error(`Kredensial Tender ${actor} belum tersedia.`);
  return {
    username,
    password
  };
}

export function stageById(id, stages = stagesForScenario()) {
  const stage = stages.find(item => item.id === id);
  if (!stage) throw new Error(`Tahap Tender tidak dikenal: ${id}`);
  return stage;
}

export function assertCheckpoint(state, stage, stages = stagesForScenario(state)) {
  const index = stages.findIndex(item => item.id === stage.id);
  if (index < 0) throw new Error('Tahap tidak dikenal.');
  if (state.packageType !== 'Tender') throw new Error('Manifest bukan Tender.');
  if (state.completed.length !== index
    || state.completed.some((id, i) => stages[i].id !== id)) {
    throw new Error('Urutan checkpoint tidak sesuai; tahap tidak boleh dilewati atau diulang.');
  }
  if (index > 0 && (!state.packageId || !state.packageName)) {
    throw new Error('Identitas paket Tender belum tersedia.');
  }
  if (state.inFlight) throw new Error(`Tahap ${state.inFlight} belum dipastikan hasilnya. Rekonsiliasi server sebelum melanjutkan.`);
}

export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, file);
}

export function validateRecipe(recipe) {
  if (!recipe?.entry || !recipe?.identity || !recipe?.before?.length
    || !recipe?.after?.length || !Array.isArray(recipe.actions)) {
    throw new Error('Resep UI Tender wajib memiliki entry, identity, before, actions, after; gunakan locator hasil inspeksi UI Tender.');
  }
  for (const step of [...recipe.before, ...recipe.actions, ...recipe.after]) {
    if (!['click', 'fill', 'select', 'check', 'upload', 'text', 'visible', 'enabled', 'disabled'].includes(step.action)
      || !step.selector) throw new Error('Aksi/selector resep UI Tender tidak valid.');
  }
  for (const step of [...recipe.before, ...recipe.after]) {
    if (!['text', 'visible', 'enabled', 'disabled'].includes(step.action)) {
      throw new Error('Checkpoint before/after hanya boleh memeriksa server, bukan melakukan mutasi.');
    }
  }
  for (const step of recipe.actions.filter(item => item.action === 'upload')) {
    if (!step.value || !fs.existsSync(step.value)) throw new Error('Berkas upload Tender belum tersedia.');
  }
}
