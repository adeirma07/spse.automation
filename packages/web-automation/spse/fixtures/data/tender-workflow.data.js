import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTenderTestData } from './tender.data.js';
import { tenderAccountSource } from '../../tender/accounts.js';
import { resolveSpseUiMode } from '../../utils/ui-mode.js';

const webRoot = fileURLToPath(new URL('../../../', import.meta.url));
function addDaysDdMmYyyy(ddMmYyyy, days) {
  const [day, month, year] = String(ddMmYyyy).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const pad = value => String(value).padStart(2, '0');
  return `${pad(date.getUTCDate())}-${pad(date.getUTCMonth() + 1)}-${date.getUTCFullYear()}`;
}
function jakartaIsoDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}
const cirebonQaHpsItems = [{
  jenisBarang: 'Pekerjaan revitalisasi gapura - simulasi QA',
  satuan: 'paket',
  harga: '2000000',
  keterangan: 'Item dummy untuk validasi alur Tender kelas pelatihan.',
  query: 'bangunan',
  selectText: 'Batu lainnya untuk membuat monumen atau bangunan',
}];
const cirebonQaOfferPrices = Object.freeze({
  provider: 1900000,
  provider2: 1850000,
  provider3: 1950000,
});
const cirebonQaTenderSchedule = {
  // Dates and intervals follow the durations shown by the SPSE schedule form.
  // The QA_Reza training clock is aligned five minutes before the first stage.
  trainingSessionId: 'QA_Reza',
  sessionLeadMinutes: 5,
  ranges: [
    {
      start: '27-10-2026 09:10',
      end: '01-11-2026 23:59'
    },
    {
      start: '27-10-2026 09:10',
      end: '05-11-2026 16:00'
    },
    {
      start: '30-10-2026 09:00',
      end: '30-10-2026 10:00'
    },
    {
      start: '02-11-2026 09:00',
      end: '05-11-2026 16:00'
    },
    {
      start: '05-11-2026 16:15',
      end: '05-11-2026 17:00'
    },
    {
      start: '06-11-2026 09:00',
      end: '10-11-2026 16:00'
    },
    {
      start: '11-11-2026 09:00',
      end: '12-11-2026 16:00'
    },
    {
      start: '13-11-2026 09:00',
      end: '13-11-2026 12:00'
    },
    {
      start: '13-11-2026 13:00',
      end: '13-11-2026 14:00'
    },
    {
      start: '13-11-2026 14:01',
      end: '18-11-2026 23:59'
    },
    {
      start: '23-11-2026 09:00',
      end: '23-11-2026 10:00'
    },
    {
      start: '24-11-2026 09:00',
      end: '24-11-2026 10:00'
    },
  ],
};
const cirebonQaTenderSchedule2Tahap = {
  trainingSessionId: 'QA_Reza',
  sessionLeadMinutes: 5,
  ranges: [
    {
      start: '28-10-2026 09:10',
      end: '04-11-2026 16:00'
    },
    {
      start: '28-10-2026 09:10',
      end: '06-11-2026 16:00'
    },
    {
      start: '31-10-2026 09:00',
      end: '31-10-2026 12:00'
    },
    {
      start: '31-10-2026 12:01',
      end: '06-11-2026 16:00'
    },
    {
      start: '07-11-2026 09:00',
      end: '09-11-2026 16:00'
    },
    {
      start: '10-11-2026 09:00',
      end: '11-11-2026 16:00'
    },
    {
      start: '12-11-2026 09:00',
      end: '12-11-2026 12:00'
    },
    {
      start: '12-11-2026 13:00',
      end: '12-11-2026 16:00'
    },
    {
      start: '13-11-2026 09:00',
      end: '18-11-2026 23:59'
    },
    {
      start: '19-11-2026 09:00',
      end: '26-11-2026 16:00'
    },
    {
      start: '22-11-2026 09:00',
      end: '22-11-2026 12:00'
    },
    {
      start: '22-11-2026 12:01',
      end: '26-11-2026 16:00'
    },
    {
      start: '27-11-2026 09:00',
      end: '28-11-2026 16:00'
    },
    {
      start: '29-11-2026 09:00',
      end: '29-11-2026 16:00'
    },
    {
      start: '30-11-2026 09:00',
      end: '30-11-2026 16:00'
    },
    {
      start: '01-12-2026 09:00',
      end: '03-12-2026 16:00'
    },
    {
      start: '04-12-2026 09:00',
      end: '05-12-2026 16:00'
    },
    {
      start: '06-12-2026 09:00',
      end: '06-12-2026 12:00'
    },
    {
      start: '06-12-2026 13:00',
      end: '06-12-2026 16:00'
    },
    {
      start: '07-12-2026 09:00',
      end: '12-12-2026 23:59'
    },
    {
      start: '14-12-2026 09:00',
      end: '15-12-2026 16:00'
    },
    {
      start: '16-12-2026 09:00',
      end: '20-12-2026 16:00'
    },
  ],
};

// Ubah skenario bisnis di sini. Password tetap di .env lokal.
const SCHEDULE_MAP_1FILE = Object.freeze({
  clarification: 2,
  offerSubmission: 3,
  opening: 4,
  evaluation: 5,
  qualification: 6,
  winnerDecision: 7,
  winnerAnnouncement: 8,
  objection: 9,
  sppbj: 10,
  contract: 11,
});

const SCHEDULE_MAP_PASCA_2FILE = Object.freeze({
  clarification: 2,
  offerSubmission: 3,
  offerFile1: 3,
  file1Evaluation: 4,
  opening: 4,
  file1Announcement: 5,
  file2Evaluation: 6,
  qualification: 7,
  winnerDecision: 8,
  winnerAnnouncement: 9,
  objection: 10,
  sppbj: 11,
  contract: 12,
});

const cirebonQaTenderSchedulePasca2File = {
  trainingSessionId: 'QA_Reza_Pasca2F',
  sessionLeadMinutes: 5,
  scheduleMap: SCHEDULE_MAP_PASCA_2FILE,
  ranges: [
    {
      start: '01-12-2026 09:00',
      end: '06-12-2026 23:59'
    },
    {
      start: '01-12-2026 09:00',
      end: '10-12-2026 16:00'
    },
    {
      start: '04-12-2026 09:00',
      end: '04-12-2026 12:00'
    },
    {
      start: '07-12-2026 09:00',
      end: '10-12-2026 16:00'
    },
    {
      start: '11-12-2026 09:00',
      end: '14-12-2026 16:00'
    },
    {
      start: '15-12-2026 09:00',
      end: '15-12-2026 16:00'
    },
    {
      start: '16-12-2026 09:00',
      end: '17-12-2026 16:00'
    },
    {
      start: '18-12-2026 09:00',
      end: '19-12-2026 16:00'
    },
    {
      start: '20-12-2026 09:00',
      end: '20-12-2026 12:00'
    },
    {
      start: '20-12-2026 13:00',
      end: '20-12-2026 16:00'
    },
    {
      start: '20-12-2026 16:01',
      end: '25-12-2026 23:59'
    },
    {
      start: '29-12-2026 09:00',
      end: '30-12-2026 16:00'
    },
    {
      start: '31-12-2026 09:00',
      end: '04-01-2027 16:00'
    },
  ],
};

const SCHEDULE_MAP_PRA_2FILE = Object.freeze({
  qualificationClarification: 2,
  qualificationSubmission: 3,
  qualificationEvaluation: 4,
  qualificationProof: 5,
  shortlistDecision: 6,
  shortlistAnnouncement: 7,
  prequalificationObjection: 8,
  clarification: 10,
  offerSubmission: 11,
  offerFile1: 11,
  file1Evaluation: 12,
  opening: 12,
  file1Announcement: 13,
  file2Evaluation: 14,
  winnerDecision: 15,
  winnerAnnouncement: 16,
  objection: 17,
  sppbj: 18,
  contract: 19,
});

const cirebonQaTenderSchedulePra2File = {
  trainingSessionId: 'QA_Reza_Pra2F',
  sessionLeadMinutes: 5,
  scheduleMap: SCHEDULE_MAP_PRA_2FILE,
  ranges: [
    {
      start: '15-11-2026 08:00',
      end: '22-11-2026 16:00'
    },
    {
      start: '15-11-2026 08:00',
      end: '23-11-2026 16:00'
    },
    {
      start: '18-11-2026 09:00',
      end: '18-11-2026 12:00'
    },
    {
      start: '18-11-2026 12:01',
      end: '24-11-2026 16:00'
    },
    {
      start: '25-11-2026 09:00',
      end: '26-11-2026 16:00'
    },
    {
      start: '27-11-2026 09:00',
      end: '27-11-2026 16:00'
    },
    {
      start: '28-11-2026 09:00',
      end: '28-11-2026 16:00'
    },
    {
      start: '29-11-2026 09:00',
      end: '29-11-2026 16:00'
    },
    {
      start: '30-11-2026 09:00',
      end: '04-12-2026 16:00'
    },
    {
      start: '05-12-2026 08:00',
      end: '11-12-2026 16:00'
    },
    {
      start: '07-12-2026 09:00',
      end: '07-12-2026 12:00'
    },
    {
      start: '07-12-2026 12:01',
      end: '11-12-2026 16:00'
    },
    {
      start: '12-12-2026 09:00',
      end: '13-12-2026 16:00'
    },
    {
      start: '14-12-2026 09:00',
      end: '14-12-2026 16:00'
    },
    {
      start: '15-12-2026 09:00',
      end: '16-12-2026 16:00'
    },
    {
      start: '17-12-2026 09:00',
      end: '17-12-2026 12:00'
    },
    {
      start: '17-12-2026 13:00',
      end: '17-12-2026 16:00'
    },
    {
      start: '18-12-2026 09:00',
      end: '22-12-2026 16:00'
    },
    {
      start: '23-12-2026 09:00',
      end: '24-12-2026 16:00'
    },
    {
      start: '26-12-2026 09:00',
      end: '30-12-2026 16:00'
    },
  ],
};

const SCHEDULE_MAP_2TAHAP = Object.freeze({
  qualificationClarification: 2,
  qualificationSubmission: 3,
  qualificationEvaluation: 4,
  qualificationProof: 5,
  shortlistDecision: 6,
  shortlistAnnouncement: 7,
  prequalificationObjection: 8,
  clarification: 10,
  offerFile1: 11,
  offerSubmission: 11,
  file1Evaluation: 12,
  opening: 12,
  technicalEqualization: 13,
  file1Announcement: 14,
  offerFile2: 15,
  file2Evaluation: 16,
  winnerDecision: 17,
  winnerAnnouncement: 18,
  objection: 19,
  sppbj: 20,
  contract: 21,
});

const SCHEDULE_MAP_SELEKSI_2FILE = Object.freeze({
  qualificationClarification: 2,
  qualificationSubmission: 3,
  qualificationEvaluation: 4,
  qualificationProof: 5,
  shortlistDecision: 6,
  shortlistAnnouncement: 7,
  prequalificationObjection: 8,
  clarification: 10,
  offerSubmission: 11,
  offerFile1: 11,
  file1Evaluation: 12,
  opening: 12,
  file1Announcement: 13,
  file2Evaluation: 14,
  winnerDecision: 15,
  winnerAnnouncement: 16,
  objection: 17,
  negotiation: 18,
  sppbj: 19,
  contract: 20,
});

const cirebonQaTenderScheduleSeleksi2File = {
  trainingSessionId: 'QA_Reza',
  sessionLeadMinutes: 5,
  scheduleMap: SCHEDULE_MAP_SELEKSI_2FILE,
  ranges: [
    {
      start: '15-11-2026 08:00',
      end: '22-11-2026 16:00'
    },
    {
      start: '15-11-2026 08:00',
      end: '23-11-2026 16:00'
    },
    {
      start: '18-11-2026 09:00',
      end: '18-11-2026 12:00'
    },
    {
      start: '18-11-2026 12:01',
      end: '24-11-2026 16:00'
    },
    {
      start: '25-11-2026 09:00',
      end: '26-11-2026 16:00'
    },
    {
      start: '27-11-2026 09:00',
      end: '27-11-2026 16:00'
    },
    {
      start: '28-11-2026 09:00',
      end: '28-11-2026 16:00'
    },
    {
      start: '29-11-2026 09:00',
      end: '29-11-2026 16:00'
    },
    {
      start: '30-11-2026 09:00',
      end: '04-12-2026 16:00'
    },
    {
      start: '05-12-2026 08:00',
      end: '11-12-2026 16:00'
    },
    {
      start: '07-12-2026 09:00',
      end: '07-12-2026 12:00'
    },
    {
      start: '07-12-2026 12:01',
      end: '11-12-2026 16:00'
    },
    {
      start: '12-12-2026 09:00',
      end: '13-12-2026 16:00'
    },
    {
      start: '14-12-2026 09:00',
      end: '14-12-2026 16:00'
    },
    {
      start: '15-12-2026 09:00',
      end: '16-12-2026 16:00'
    },
    {
      start: '17-12-2026 09:00',
      end: '17-12-2026 12:00'
    },
    {
      start: '17-12-2026 13:00',
      end: '17-12-2026 16:00'
    },
    {
      start: '18-12-2026 09:00',
      end: '22-12-2026 16:00'
    },
    {
      start: '23-12-2026 09:00',
      end: '23-12-2026 16:00'
    },
    {
      start: '24-12-2026 09:00',
      end: '25-12-2026 16:00'
    },
    {
      start: '26-12-2026 09:00',
      end: '30-12-2026 16:00'
    },
  ],
};

export const TENDER_SCENARIO = {
  id: 'cirebon-dishub-tender',
  baseUrl: 'https://pengadaan.eproc.dev/spse/',
  creationFallbackUrl: 'https://pengadaan.eproc.dev/spse/login',
  kuppbjLoginUrl: 'https://pengadaan.eproc.dev/spse/login',
  organization: 'KOTA CIREBON',
  workUnit: 'DINAS PERHUBUNGAN', // Satker persona login, bukan filter RUP.
  rupWorkUnit: 'DINAS LINGKUNGAN HIDUP',
  procurementType: 'Pekerjaan Konstruksi',
  rupId: '66962973',
  year: '2026',
  rupIndex: 1,
  rupName: 'Pembangunan Sistem Pengendalian dan Penyaluran Lindi',
  retryHours: 2,
  stageTimeoutMs: 900000,
  kuppbjName: 'Vanya Nasyidah',
  pokjaTeam: 'Cirebon Pokja Trial',
  pokjaMembers: ['Zelaya Susanti', 'Agus Iswahyudi', 'Najwa Yuliarti'],
  providerName: 'ANGSAE BARU',
  accounts: {
    ppk: 'spseppkmultisingle@mailnesia.com',
    pp: 'spseppms@mailnesia.com',
    kuppbj: 'spsekuppbjmm@mailnesia.com',
    pokja1: 'spsepokjammm@mailnesia.com',
    pokja2: 'spsepokjamms@mailnesia.com',
    pokja3: 'spsepokjamsm@mailnesia.com',
    provider: 'akunpengadaan17@mailnesia.com',
  },
  // Data PPK yang benar-benar dipakai runner. PDF ini khusus skenario QA.
  hpsItems: [
    {
      jenisBarang: 'pipa',
      satuan: 'pcs',
      harga: '1000000',
      keterangan: 'Pipa',
      query: 'pipa',
      selectText: 'Pipa/ slang kain'
    },
    {
      jenisBarang: 'selang kain',
      satuan: 'pcs',
      harga: '1000000',
      keterangan: 'Selang kain',
      query: 'pipa',
      selectText: 'Pipa/ slang kain'
    },
  ],
  // Data berikut adalah target skenario; tahap preparation dan tender lanjutan
  // tetap memerlukan input QA yang benar sebelum dapat dijalankan.
  selection: {
    qualificationMethod: 'Pascakualifikasi',
    documentMethod: 'Satu File',
    evaluationMethod: 'Harga Terendah Sistem Gugur',
    businessQualification: 'Kecil',
    offerValidityDays: 60,
    // ID checklist QA dari form Tender konstruksi yang telah diinspeksi.
    offerRequirementIds: ['336', '337', '340', '341', '342', '344', '347'],
  },
  documents: {
    preparation: '../common-module/fixtures/documents/datatest.pdf',
    notaDinasPpk: '../common-module/fixtures/documents/datatest.pdf',
    reviewMinutes: null,
    assignment: '../common-module/fixtures/documents/datatest.pdf',
    selection: null,
    bahp: null,
    sppbj: null,
    contract: null,
  },
  // Isian Pokja untuk tahap preparation. Nilai null sengaja menghentikan
  // runner sampai data bisnis yang benar diberikan; jangan memakai nilai
  // contoh untuk melewati validasi server.
  preparation: {
    // Dua belas baris wajib berbentuk [{ start: 'DD-MM-YYYY HH:mm', end: ... }].
    // Tambahkan trainingSessionId/sessionLeadMinutes bila jadwal harus
    // mengaktifkan sesi QA bernama dan menyetel jamnya sebelum tahap pertama.
    // Jadwal harus mematuhi aturan durasi dan urutan yang ditampilkan SPSE.
    schedule: null,
    // Contoh bentuk: { source: 'sbu', query: '...', classification: '...',
    // administrativeIndexes: [0], technicalIndexes: [0] }.
    qualification: null,
    reviewInvitation: null,
  },
  // Harga QA untuk penawaran langsung lewat UI SPSE v6, bukan client APENDO.
  offer: { prices: {} },
  contract: {
    number: null,
    value: null,
    signedAt: null
  },
};

const CIREBON_PRESETS = Object.freeze({
  'cirebon-dishub': {
    id: 'cirebon-dishub-tender-new',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517344',
    rupName: 'Revitalisasi Gapura Batas Kota (Tuparev)',
    packageName: null,
    deliveryLocation: 'Simulasi QA - Tuparev, Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: null,
      metodeValue: null,
      qualificationMethod: 'Pascakualifikasi',
      documentMethod: 'Satu File',
      evaluationMethod: 'Harga Terendah Sistem Gugur',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedule,
    scheduleMap: SCHEDULE_MAP_1FILE,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002'
    },
  },
  'cirebon-barang-1file': {
    id: 'cirebon-barang-1file',
    rupWorkUnit: 'BADAN PENANGGULANGAN BENCANA DAERAH',
    rupId: '50390862',
    rupName: 'Paket Tender cepat Barang 1 M',
    packageName: '[QA][IRMA][Automation] Pengadaan Barang Satu File',
    deliveryLocation: 'Simulasi QA - Pengadaan Barang, Kota Cirebon',
    procurementType: 'Pengadaan Barang',
    selection: {
      rupMetodeLabel: 'Tender Cepat',
      metodeLabel: 'Tender',
      kategoriId: '0',
      metodeValue: '0',
      qualificationMethod: 'Pascakualifikasi',
      documentMethod: 'Satu File',
      evaluationMethod: 'Harga Terendah Sistem Gugur',
      businessQualification: 'Kecil',
    },
    hpsItems: [{
      jenisBarang: 'Pengadaan Barang Simulasi QA',
      satuan: 'paket',
      harga: 2000000,
      keterangan: 'Item dummy untuk validasi alur Tender Pengadaan Barang kelas pelatihan.',
      query: 'pipa',
      selectText: 'Pipa/ slang kain',
    }],
    schedule: cirebonQaTenderSchedule,
    scheduleMap: SCHEDULE_MAP_1FILE,
    qualification: {
      source: 'kbli',
      query: '46901',
      classification: '46901',
      kbkiQuery: 'pipa',
      kbkiCode: '2799800005',
    },
  },
  'cirebon-2tahap': {
    id: 'cirebon-2tahap-shelter-pmks',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517340',
    rupName: 'Lanjutan Pembangunan Shelter PMKS Dinas Sosial',
    packageName: '[QA][IRMA][Automation] Lanjutan Pembangunan Shelter PMKS Dinas Sosial',
    deliveryLocation: 'Simulasi QA - Shelter PMKS, Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: '2',
      metodeValue: '16',
      qualificationMethod: 'Prakualifikasi',
      documentMethod: 'Dua Tahap',
      evaluationMethod: 'Harga Terendah Ambang Batas',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedule2Tahap,
    scheduleMap: SCHEDULE_MAP_2TAHAP,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002'
    },
  },
  'cirebon-pasca-2file': {
    id: 'cirebon-pasca-2file',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517344',
    rupName: 'Revitalisasi Gapura Batas Kota (Tuparev)',
    packageName: '[QA][IRMA][Automation] Revitalisasi Gapura Batas Kota (Tuparev)',
    deliveryLocation: 'Simulasi QA - Pascakualifikasi 2 File, Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: '2',
      metodeValue: '14',
      qualificationMethod: 'Pascakualifikasi',
      documentMethod: 'Dua File',
      evaluationMethod: 'Harga Terendah Ambang Batas',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedulePasca2File,
    scheduleMap: SCHEDULE_MAP_PASCA_2FILE,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002',
    },
  },
  'cirebon-pasca-1tahap': {
    id: 'cirebon-pasca-1tahap',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517344',
    rupName: 'Revitalisasi Gapura Batas Kota (Tuparev)',
    packageName: '[QA][IRMA][Automation] Revitalisasi Gapura Batas Kota (Tuparev)',
    deliveryLocation: 'Simulasi QA - Pascakualifikasi 1 Tahap (via Pasca 1 File SPSE), Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: '2',
      metodeValue: '13',
      qualificationMethod: 'Pascakualifikasi',
      documentMethod: 'Satu File',
      evaluationMethod: 'Harga Terendah Sistem Gugur',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedule,
    scheduleMap: SCHEDULE_MAP_1FILE,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002',
    },
  },
  'cirebon-pasca-2tahap': {
    id: 'cirebon-pasca-2tahap',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517344',
    rupName: 'Revitalisasi Gapura Batas Kota (Tuparev)',
    packageName: '[QA][IRMA][Automation] Revitalisasi Gapura Batas Kota (Tuparev)',
    deliveryLocation: 'Simulasi QA - Pascakualifikasi 2 Tahap (via Pasca 1 File SPSE), Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: '2',
      metodeValue: '13',
      qualificationMethod: 'Pascakualifikasi',
      documentMethod: 'Satu File',
      evaluationMethod: 'Harga Terendah Sistem Gugur',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedule,
    scheduleMap: SCHEDULE_MAP_1FILE,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002',
    },
  },
  'cirebon-pra-1tahap': {
    id: 'cirebon-pra-1tahap',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517344',
    rupName: 'Revitalisasi Gapura Batas Kota (Tuparev)',
    packageName: '[QA][IRMA][Automation] Revitalisasi Gapura Batas Kota (Tuparev)',
    deliveryLocation: 'Simulasi QA - Prakualifikasi 1 Tahap (via Pasca 1 File SPSE), Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: '2',
      metodeValue: '13',
      qualificationMethod: 'Pascakualifikasi',
      documentMethod: 'Satu File',
      evaluationMethod: 'Harga Terendah Sistem Gugur',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedule,
    scheduleMap: SCHEDULE_MAP_1FILE,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002',
    },
  },
  'cirebon-pra-1file': {
    id: 'cirebon-pra-1file',
    rupWorkUnit: 'DINAS PEKERJAAN UMUM DAN TATA RUANG',
    rupId: '66517344',
    rupName: 'Revitalisasi Gapura Batas Kota (Tuparev)',
    packageName: '[QA][IRMA][Automation] Revitalisasi Gapura Batas Kota (Tuparev)',
    deliveryLocation: 'Simulasi QA - Prakualifikasi 2 File (SPSE metodeValue 15), Kota Cirebon',
    procurementType: 'Pekerjaan Konstruksi',
    selection: {
      metodeLabel: 'Tender',
      kategoriId: '2',
      metodeValue: '15',
      qualificationMethod: 'Prakualifikasi',
      documentMethod: 'Dua File',
      evaluationMethod: 'Harga Terendah Ambang Batas',
      businessQualification: 'Kecil',
    },
    schedule: cirebonQaTenderSchedulePra2File,
    scheduleMap: SCHEDULE_MAP_PRA_2FILE,
    qualification: {
      source: 'sbu',
      query: 'BG002',
      classification: 'BG002',
    },
  },
  'cirebon-seleksi-2file': {
    id: 'cirebon-seleksi-2file',
    rupWorkUnit: 'DINAS PERHUBUNGAN',
    rupId: '67334321',
    rupName: 'Jasa Konsultansi Penyusunan Rencana Induk Jaringan LLAJ',
    packageName: '[QA][IRMA][Automation] Jasa Konsultansi Penyusunan Rencana Induk Jaringan LLAJ',
    deliveryLocation: 'Simulasi QA - Rencana Induk Jaringan LLAJ, Kota Cirebon',
    procurementType: 'Jasa Konsultansi Badan Usaha Non Konstruksi',
    selection: {
      metodeLabel: 'Seleksi',
      kategoriId: '1',
      metodeValue: '18',
      qualificationMethod: 'Prakualifikasi',
      documentMethod: 'Dua File',
      evaluationMethod: 'Kualitas dan Biaya',
      bobotTeknis: 80,
      ambangBatas: 70,
      businessQualification: null,
    },
    schedule: cirebonQaTenderScheduleSeleksi2File,
    scheduleMap: SCHEDULE_MAP_SELEKSI_2FILE,
    qualification: {
      source: 'lainnya',
      query: '7110 - Aktivitas Arsitektural dan Enjinering, serta Konsultansi Teknis Terkait',
      classification: '7110 - Aktivitas Arsitektural dan Enjinering, serta Konsultansi Teknis Terkait',
    },
  },
});

export function createTenderWorkflowData(environment = process.env) {
  const scenario = structuredClone(TENDER_SCENARIO);
  const scenarioKey = environment.SPSE_TENDER_SCENARIO || '';
  if (scenarioKey && ![
    'legacy',
    'cirebon-dishub',
    'cirebon-barang-1file',
    'cirebon-pasca-2file',
    'cirebon-pasca-1tahap',
    'cirebon-pasca-2tahap',
    'cirebon-pra-1file',
    'cirebon-pra-1tahap',
    'cirebon-2tahap',
    'cirebon-seleksi-2file',
  ].includes(scenarioKey)) {
    throw new Error('SPSE_TENDER_SCENARIO tidak dikenal.');
  }
  const preset = CIREBON_PRESETS[scenarioKey] || null;
  const cirebon = Boolean(preset);
  scenario.scenarioKey = scenarioKey || 'legacy';
  scenario.accountSource = tenderAccountSource(environment);
  if (cirebon && scenario.accountSource !== 'oap') throw new Error('Preset Cirebon Dishub wajib memakai akun canonical OAP/Non Tender.');
  scenario.uiMode = resolveSpseUiMode(environment.SPSE_UI_MODE || (cirebon ? 'new' : undefined));
  if (scenario.accountSource === 'oap') {
    scenario.id = preset ? preset.id : 'oap-accounts-tender';
    const url = new URL(environment.SPSE_TENDER_BASE_URL
      || (cirebon ? 'https://pengadaan.eproc.dev/spse/' : environment.SPSE_BASE_URL)
      || scenario.baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Host Tender harus HTTPS tanpa kredensial pada URL.');
    if (cirebon && url.origin !== 'https://pengadaan.eproc.dev') {
      throw new Error(`Preset Tender Cirebon hanya boleh memakai https://pengadaan.eproc.dev; target saat ini ${url.origin}.`);
    }
    scenario.baseUrl = new URL('/spse/', url).href;
    scenario.actorLoginUrl = new URL('/spse/login', url).href;
    const fallbackUrl = new URL(environment.SPSE_TENDER_FALLBACK_URL
      || (cirebon ? TENDER_SCENARIO.creationFallbackUrl : new URL('/spse/login', url).href));
    if (cirebon && fallbackUrl.origin !== 'https://pengadaan.eproc.dev') {
      throw new Error(`Fallback Tender Cirebon hanya boleh memakai https://pengadaan.eproc.dev; target saat ini ${fallbackUrl.origin}.`);
    }
    scenario.creationFallbackUrl = cirebon ? new URL('/spse/login', fallbackUrl).href : fallbackUrl.href;
    scenario.kuppbjLoginUrl = scenario.creationFallbackUrl;
    scenario.organization = cirebon ? 'KOTA CIREBON' : environment.SPSE_PPK_ORGANIZATION?.trim() || null;
    scenario.workUnit = cirebon ? 'DINAS PERHUBUNGAN' : environment.SPSE_PPK_WORK_UNIT?.trim() || null;
    scenario.rupWorkUnit = environment.SPSE_TENDER_SATKER?.trim() || preset?.rupWorkUnit || null;
    scenario.year = cirebon ? (environment.SPSE_TENDER_YEAR || '2026') : scenario.year;
    scenario.rupId = environment.SPSE_TENDER_RUP_ID?.trim() || preset?.rupId || null;
    scenario.rupName = environment.SPSE_TENDER_RUP_NAME?.trim() || preset?.rupName || null;
    const configuredPackageName = environment.SPSE_TENDER_PACKAGE_NAME?.trim();
    scenario.packageName = (preset?.packageName && configuredPackageName && /tuparev/i.test(configuredPackageName))
      ? preset.packageName
      : (configuredPackageName || preset?.packageName || null);
    if (scenario.packageName && /codex/i.test(scenario.packageName)) {
      throw new Error('Nama paket QA Tender tidak boleh memuat Codex.');
    }
    scenario.packageLocation = environment.SPSE_TENDER_PACKAGE_LOCATION?.trim() || preset?.deliveryLocation || null;
    scenario.kuppbjName = environment.SPSE_UKPBJ_DISPLAY_NAME?.trim() || (cirebon ? TENDER_SCENARIO.kuppbjName : null);
    if (preset) {
      scenario.procurementType = preset.procurementType;
      Object.assign(scenario.selection, preset.selection);
      if (environment.SPSE_TENDER_BUSINESS_QUALIFICATION?.trim()) {
        scenario.selection.businessQualification = environment.SPSE_TENDER_BUSINESS_QUALIFICATION.trim();
      }
    }
    const providerPrefix = environment.SPSE_TENDER_PROVIDER_USERNAME?.trim()
      ? 'SPSE_TENDER_PROVIDER'
      : 'SPSE_PROVIDER';
    scenario.providerName = (providerPrefix === 'SPSE_TENDER_PROVIDER'
      ? environment.SPSE_TENDER_PROVIDER_DISPLAY_NAME?.trim()
      : environment.SPSE_PROVIDER_DISPLAY_NAME?.trim())
      || null;
    scenario.providerAccounts = [1, 2, 3].map(index => {
      const suffix = index === 1 ? '' : `_${index}`;
      return {
        actor: index === 1 ? 'provider' : `provider${index}`,
        username: environment[`${providerPrefix}${suffix}_USERNAME`]?.trim() || null,
        displayName: environment[`${providerPrefix}${suffix}_DISPLAY_NAME`]?.trim()
          || (index === 1 ? scenario.providerName : null),
      };
    }).filter(provider => provider.username || provider.displayName);
    scenario.pokjaTeam = environment.SPSE_POKJA_NAME?.trim() || (cirebon ? TENDER_SCENARIO.pokjaTeam : null);
    scenario.pokjaMembers = [1, 2, 3].map(index => environment[`SPSE_POKJA_${index}_DISPLAY_NAME`]?.trim()
      || (cirebon ? TENDER_SCENARIO.pokjaMembers[index - 1] : null));
    scenario.hpsItems = cirebon ? structuredClone(preset?.hpsItems || cirebonQaHpsItems) : [];
    if (cirebon) {
      scenario.documents.preparation = '../common-module/fixtures/documents/tender-cirebon-qa/kak-spesifikasi-simulasi-qa.pdf';
      scenario.documents.notaDinasPpk = '../common-module/fixtures/documents/tender-cirebon-qa/nota-dinas-ppk-simulasi-qa.pdf';
      scenario.documents.assignment = '../common-module/fixtures/documents/tender-cirebon-qa/nota-dinas-ukpbj-simulasi-qa.pdf';
      scenario.documents.reviewMinutes = '../common-module/fixtures/documents/tender-cirebon-qa/ba-reviu-simulasi-qa.pdf';
      scenario.documents.contractDraft = '../common-module/fixtures/documents/tender-cirebon-qa/rancangan-kontrak-simulasi-qa.pdf';
      scenario.documents.briefDescription = '../common-module/fixtures/documents/tender-cirebon-qa/uraian-singkat-simulasi-qa.pdf';
      scenario.preparation = {
        schedule: {
          ...structuredClone(preset.schedule),
          trainingSessionId: environment.SPSE_TRAINING_SESSION_ID?.trim() || preset.schedule.trainingSessionId,
          scheduleMap: preset.scheduleMap,
        },
        qualification: {
          source: preset.qualification.source,
          query: preset.qualification.query,
          classification: preset.qualification.classification,
          kbkiQuery: preset.qualification.kbkiQuery,
          kbkiCode: preset.qualification.kbkiCode,
          administrativeIndexes: [],
          technicalIndexes: [1],
        },
        reviewInvitation: {
          start: '28-10-2026 09:00',
          end: '28-10-2026 10:00',
          documentNumber: 'BA-REVIU-QA/CRB/001',
          place: 'Ruang Rapat QA - Simulasi',
          mechanism: 'Online',
          link: 'https://example.invalid/qa-cirebon-tender-review',
          bring: 'Dokumen persiapan pemilihan simulasi QA.',
          attendees: 'Pokja Cirebon Pokja Trial dan PPK (simulasi QA).',
        },
      };
      const providerQualificationDocument = environment.SPSE_TENDER_PROVIDER_QUALIFICATION_DOCUMENT?.trim()
        || '../common-module/fixtures/documents/datatest.pdf';
      scenario.providerQualification = {
        businessPermits: 'all',
        personnel: 'all',
        experience: 'all',
        ongoingWork: [],
        equipment: 'all',
        otherRequirementFile: path.resolve(webRoot, providerQualificationDocument),
      };
    }
    const offerPriceEnvironmentKeys = {
      provider: 'SPSE_TENDER_PROVIDER_1_OFFER_PRICE',
      provider2: 'SPSE_TENDER_PROVIDER_2_OFFER_PRICE',
      provider3: 'SPSE_TENDER_PROVIDER_3_OFFER_PRICE',
    };
    scenario.offer.prices = Object.fromEntries(
      (scenario.providerAccounts || []).map(provider => {
        const configuredPrice = environment[offerPriceEnvironmentKeys[provider.actor]];
        const qaDefaultPrice = cirebon ? cirebonQaOfferPrices[provider.actor] : null;
        return [provider.actor, configuredPrice ? Number(configuredPrice) : qaDefaultPrice];
      }),
    );
    if (environment.SPSE_TENDER_CONTRACT_NUMBER?.trim()) {
      scenario.contract.number = environment.SPSE_TENDER_CONTRACT_NUMBER.trim();
    }
    if (environment.SPSE_TENDER_CONTRACT_VALUE) {
      scenario.contract.value = Number(environment.SPSE_TENDER_CONTRACT_VALUE);
    }
    // Never inherit OAP's Non-Tender RUP, HPS, PP assignment or manifest.
    scenario.accounts = {};
  }
  scenario.kuppbjName = environment.SPSE_TENDER_KUPPBJ_DISPLAY_NAME || scenario.kuppbjName;
  if (scenario.accountSource === 'legacy') scenario.providerName = environment.SPSE_TENDER_PROVIDER_DISPLAY_NAME || scenario.providerName;
  scenario.pokjaTeam = environment.SPSE_TENDER_POKJA_NAME || scenario.pokjaTeam;
  scenario.rupWorkUnit = environment.SPSE_TENDER_SATKER || scenario.rupWorkUnit;
  scenario.procurementType = environment.SPSE_TENDER_JENIS_PENGADAAN || scenario.procurementType;
  const keyTag = scenario.scenarioKey.toUpperCase();
  const sppbjRange = preset?.schedule?.ranges?.[preset?.scheduleMap?.sppbj];
  const defaultSppbjDate = sppbjRange?.start?.split(' ')[0] || '14-12-2026';
  const includePerformanceGuarantee = !/konsultansi/i.test(scenario.procurementType || '');
  const defaultSppbjFields = cirebon ? {
    'sppbj.sppbj_lamp': '1 (satu) Berkas',
    'sppbj.sppbj_tgl_kirim': defaultSppbjDate,
    'sppbj.sppbj_kota': 'Kota Cirebon',
    'sppbj.jabatan_ppk_sppbj': 'Pejabat Pembuat Komitmen',
    'sppbj.alamat_satker': 'Jl. Siliwangi No. 1, Kota Cirebon',
    ...(includePerformanceGuarantee ? {
      'sppbj.jaminan_pelaksanaan': '92500',
      'sppbj.masa_berlaku_jaminan': '60',
    } : {}),
  } : null;
  scenario.sppbj = {
    number: environment.SPSE_TENDER_SPPBJ_NUMBER?.trim() || (cirebon ? `027/SPPBJ-QA/${keyTag}` : null),
    fields: environment.SPSE_TENDER_SPPBJ_FIELDS ? JSON.parse(environment.SPSE_TENDER_SPPBJ_FIELDS) : defaultSppbjFields,
  };
  const winnerAnnouncementRange = preset?.schedule?.ranges?.[preset?.scheduleMap?.winnerAnnouncement];
  const defaultBahpDate = winnerAnnouncementRange?.start?.split(' ')[0] || '06-12-2026';
  const defaultBeritaAcara = cirebon ? [{
    kind: 'UPLOAD_BA_HASIL_LELANG',
    number: `027/BAHP-QA/REZA/2026/${keyTag}`,
    date: defaultBahpDate,
    file: path.resolve(webRoot, '../common-module/fixtures/documents/tender-cirebon-qa/ba-reviu-simulasi-qa.pdf'),
    info: 'Berita Acara Hasil Pemilihan simulasi QA.',
  }] : [];
  scenario.beritaAcara = environment.SPSE_TENDER_BERITA_ACARA
    ? JSON.parse(environment.SPSE_TENDER_BERITA_ACARA)
    : defaultBeritaAcara;
  const contractRange = preset?.schedule?.ranges?.[preset?.scheduleMap?.contract];
  const contractStartDate = contractRange?.start?.split(' ')[0] || '16-12-2026';
  const defaultEkontrak = cirebon ? {
    paymentMethod: 'Sekaligus',
    sskkDocument: path.resolve(webRoot, '../common-module/fixtures/documents/tender-cirebon-qa/rancangan-kontrak-simulasi-qa.pdf'),
    fhoDocument: path.resolve(webRoot, '../common-module/fixtures/documents/tender-cirebon-qa/ba-reviu-simulasi-qa.pdf'),
    proofDocument: path.resolve(webRoot, '../common-module/fixtures/documents/datatest.pdf'),
    proofDate: jakartaIsoDate(),
    spmk: {
      fields: {
        'pesanan.pes_no': `027/SPMK-QA/REZA/2026/${keyTag}`,
        'pesanan.pes_tgl': addDaysDdMmYyyy(contractStartDate, 1),
        tgl_diterima: addDaysDdMmYyyy(contractStartDate, 1),
        'content.waktu_penyelesaian': '1 hari kalender',
        tgl_selesai: addDaysDdMmYyyy(contractStartDate, 2),
        'content.kota_pesanan': 'Kota Cirebon',
        'content.wakil_sah_rekanan': 'Direktur Penyedia (Simulasi QA)',
        'content.jabatan_wakil_rekanan': 'Direktur',
      },
    },
    payment: {
      fields: {
        'bap.jabatan_penandatangan_sk': 'Kepala Dinas (Simulasi QA)',
        'bap.kontrak_wakil_penyedia': 'Direktur Penyedia (Simulasi QA)',
        'bap.kontrak_jabatan_wakil': 'Direktur',
        'bap.bap_no': `027/BAP-QA/REZA/2026/${keyTag}`,
        'bap.bap_tgl': addDaysDdMmYyyy(contractStartDate, 3),
        'bap.bast_no': `027/BAST-QA/REZA/2026/${keyTag}`,
        'bap.bast_tgl': addDaysDdMmYyyy(contractStartDate, 2),
      },
    },
  } : null;
  const defaultContractFields = cirebon ? {
    'kontrak.kontrak_lingkup_pekerjaan': `Lingkup pekerjaan simulasi QA untuk ${preset?.rupName || scenario.rupName}.`,
    'kontrak.kontrak_tanggal': contractStartDate,
    'kontrak.kontrak_kota': 'Kota Cirebon',
    'kontrak.jabatan_ppk_kontrak': 'Pejabat Pembuat Komitmen',
    'kontrak.no_sk_ppk_kontrak': '800/SK-PPK/QA-REZA/2026',
    'kontrak.kontrak_wakil_penyedia': 'Direktur Penyedia (Simulasi QA)',
    'kontrak.kontrak_jabatan_wakil': 'Direktur',
    'kontrak.kontrak_namarekening': 'Bank BJB QA (Simulasi)',
    'kontrak.kontrak_norekening': '0012345678901',
    'kontrak.kontrak_namapemilikrekening': 'Penyedia QA Simulasi',
  } : null;
  scenario.ekontrak = environment.SPSE_TENDER_ECONTRACT ? JSON.parse(environment.SPSE_TENDER_ECONTRACT) : defaultEkontrak;
  scenario.contract.fields = environment.SPSE_TENDER_CONTRACT_FIELDS ? JSON.parse(environment.SPSE_TENDER_CONTRACT_FIELDS) : defaultContractFields;
  if (environment.SPSE_TENDER_HPS_ITEMS) scenario.hpsItems = JSON.parse(environment.SPSE_TENDER_HPS_ITEMS);
  if (!Array.isArray(scenario.hpsItems)) throw new Error('SPSE_TENDER_HPS_ITEMS harus array JSON.');
  const data = createTenderTestData({
    metodeLabel: scenario.selection?.metodeLabel || 'Tender',
    satkerQuery: scenario.rupWorkUnit,
    rupIndex: Number(environment.SPSE_TENDER_RUP_INDEX || scenario.rupIndex),
  });
  data.package.kbkiItems = structuredClone(scenario.hpsItems);
  if ((scenario.accountSource === 'legacy' && !data.package.kbkiItems.length) || data.package.kbkiItems.some(item =>
    !Number.isFinite(Number(item.harga)) || Number(item.harga) <= 0
    || !item.jenisBarang || !item.satuan || !item.query || !item.selectText)) {
    throw new Error('Setiap item HPS Tender wajib memiliki harga positif, barang, satuan, query dan deskripsi KBKI.');
  }
  data.preparation = structuredClone(scenario.preparation);
  data.documents.preparation = path.resolve(webRoot, environment.SPSE_TENDER_PREPARATION_DOCUMENT || scenario.documents.preparation);
  data.documents.notaDinasPpk = path.resolve(webRoot, environment.SPSE_TENDER_NOTA_DINAS_DOCUMENT || scenario.documents.notaDinasPpk);
  data.documents.tenderPreparation = {
    specification: path.resolve(webRoot, environment.SPSE_TENDER_SPECIFICATION_DOCUMENT || scenario.documents.preparation),
    contractDraft: path.resolve(webRoot, environment.SPSE_TENDER_CONTRACT_DRAFT_DOCUMENT || scenario.documents.contractDraft || scenario.documents.preparation),
    briefDescription: path.resolve(webRoot, environment.SPSE_TENDER_BRIEF_DESCRIPTION_DOCUMENT || scenario.documents.briefDescription || scenario.documents.preparation),
  };
  data.documents.reviewMinutes = environment.SPSE_TENDER_REVIEW_MINUTES_DOCUMENT
    ? path.resolve(webRoot, environment.SPSE_TENDER_REVIEW_MINUTES_DOCUMENT)
    : scenario.documents.reviewMinutes
      ? path.resolve(webRoot, scenario.documents.reviewMinutes)
      : null;
  if (environment.SPSE_TENDER_PREPARATION_SCHEDULE) {
    data.preparation.schedule = JSON.parse(environment.SPSE_TENDER_PREPARATION_SCHEDULE);
  }
  if (environment.SPSE_TENDER_PREPARATION_QUALIFICATION) {
    data.preparation.qualification = JSON.parse(environment.SPSE_TENDER_PREPARATION_QUALIFICATION);
  }
  if (environment.SPSE_TENDER_REVIEW_INVITATION) {
    data.preparation.reviewInvitation = JSON.parse(environment.SPSE_TENDER_REVIEW_INVITATION);
  }
  // The workflow scenario and packageData are both consumed by stage
  // adapters. Keep their preparation/document overrides in sync.
  scenario.preparation = structuredClone(data.preparation);
  scenario.documents.reviewMinutes = data.documents.reviewMinutes;
  scenario.documents.preparation = data.documents.preparation;
  scenario.documents.notaDinasPpk = data.documents.notaDinasPpk;
  Object.assign(data.selection, scenario.selection, {
    rupId: environment.SPSE_TENDER_RUP_ID || scenario.rupId,
    jenisPengadaanLabel: scenario.procurementType,
    rupName: environment.SPSE_TENDER_RUP_NAME || scenario.rupName,
    tahun: environment.SPSE_TENDER_YEAR || scenario.year,
  });
  scenario.rupId = data.selection.rupId;
  scenario.rupName = data.selection.rupName;
  if (!Number.isInteger(data.selection.rupIndex) || data.selection.rupIndex < 1) {
    throw new Error('RUP index harus integer >= 1.');
  }
  if (!/^\d{4}$/.test(data.selection.tahun)) throw new Error('Tahun anggaran harus empat digit.');
  if (!Number.isFinite(scenario.retryHours) || scenario.retryHours <= 0) throw new Error('retryHours harus positif.');
  return {
    ...scenario,
    packageData: data,
    assignmentDocument: path.resolve(webRoot, environment.SPSE_TENDER_ASSIGNMENT_DOCUMENT || scenario.documents.assignment),
    manifestFile: path.resolve(webRoot, environment.SPSE_TENDER_MANIFEST || `spse/runtime/tender/${scenario.id}.json`),
    recipesFile: environment.SPSE_TENDER_RECIPES ? path.resolve(webRoot, environment.SPSE_TENDER_RECIPES) : null,
  };
}
