import { loadRequiredClassifications } from '../../utils/qualification-classifications.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readPackageManifest } from '../../utils/package-manifest.js';
import { validateUniquePokjaMembers } from '../../utils/flow-integrity.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const documentPath = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);

const resumableStatuses = new Set([
  'SENT_TO_POKJA',
  'POKJA_1_APPROVED',
  'POKJA_2_APPROVED',
  'POKJA_APPROVED',
]);

function readCredential(index) {
  const username = process.env[`SPSE_POKJA_${index}_USERNAME`];
  const password = process.env[`SPSE_POKJA_${index}_PASSWORD`];
  if (!username || !password) {
    throw new Error(
      `SPSE_POKJA_${index}_USERNAME dan SPSE_POKJA_${index}_PASSWORD wajib dikonfigurasi.`
    );
  }
  return {
    index,
    label: `Pokja ${index}`,
    username,
    password,
  };
}

export function loadPokjaApprovalData({ manifestPath } = {}) {
  if (!manifestPath) {
    throw new Error(
      'SPSE_PACKAGE_MANIFEST wajib menunjuk manifest paket yang telah menyelesaikan Flow 2.'
    );
  }

  const resolvedManifestPath = path.resolve(manifestPath);
  if (!fs.existsSync(resolvedManifestPath)) {
    throw new Error(`Manifest paket tidak ditemukan: ${resolvedManifestPath}`);
  }

  const manifest = readPackageManifest(resolvedManifestPath, { allowedStatuses: [...resumableStatuses], });
  if (manifest.packageType !== 'Non-Tender'
    || manifest.metodePemilihan !== 'Penunjukan Langsung') {
    throw new Error(
      'Flow 3 hanya mendukung paket Non-Tender dengan metode Penunjukan Langsung.'
    );
  }
  if (!resumableStatuses.has(manifest.status)) {
    throw new Error(
      `Status manifest "${manifest.status}" tidak dapat dipakai Flow 3.`
    );
  }
  if (!fs.existsSync(documentPath)) {
    throw new Error(`Dokumen data test tidak ditemukan: ${documentPath}`);
  }
  const isGoods = manifest.jenisPengadaan === 'Pengadaan Barang';
  const requiresKbki = manifest.requiresKbki === true;
  const members = [1, 2, 3].map(readCredential);
  validateUniquePokjaMembers(members);

  return {
    manifest,
    manifestPath: resolvedManifestPath,
    members,
    schedule: {
      trainingSessionId: process.env.SPSE_TRAINING_SESSION_ID
        || (process.env.SPSE_FLOW3_SESSION_NUMBER
          ? Number(process.env.SPSE_FLOW3_SESSION_NUMBER)
          : null),
      sessionLeadMinutes: 60,
      evaluationStageIndex: Number(process.env.SPSE_FLOW3_SCHEDULE_ANCHOR_INDEX || 2),
      anchorDate: process.env.SPSE_FLOW3_SCHEDULE_ANCHOR_DATE || null,
      stageCount: 9,
      startHour: 8,
      endHour: 16,
      timeZone: 'Asia/Jakarta',
    },
    businessQualification:
      process.env.SPSE_FLOW3_BUSINESS_QUALIFICATION || 'Kecil',
    qualification: {
      source: 'KBLI',
      classifications: loadRequiredClassifications(),
      explicitClassification: Boolean(process.env.SPSE_FLOW3_CLASSIFICATION),
      query: process.env.SPSE_FLOW3_CLASSIFICATION_QUERY || 'makan',
      // SPSE renders the selected KBLI as `10750 - Industri Makanan dan
      // Masakan Olahan` (not the shorter 1075 code used in older fixtures).
      classification: process.env.SPSE_FLOW3_CLASSIFICATION
        || /10750\s*-\s*Industri Makanan/i,
      administrativeIndexes: process.env.SPSE_FLOW3_ADMINISTRATIVE_INDEXES === undefined
        ? (isGoods ? [4] : [4, 5])
        : process.env.SPSE_FLOW3_ADMINISTRATIVE_INDEXES.split(',').filter(value => value.trim()).map(Number),
      // Pengadaan Barang biasa tidak otomatis membutuhkan persyaratan
      // pengalaman/KBKI. Skenario khusus dapat mengisi kedua nilai ini
      // secara eksplisit bila dokumen pemilihannya memang mensyaratkan KBKI.
      technicalIndexes: process.env.SPSE_FLOW3_TECHNICAL_INDEXES === undefined
        ? (isGoods ? [] : [0, 1, 2, 3, 4])
        : process.env.SPSE_FLOW3_TECHNICAL_INDEXES.split(',').filter(value => value.trim()).map(Number),
      // The KBKI endpoint ignores one-character searches.  Use a
      // package-relevant commodity term for this health-goods scenario so
      // the async list returns an actual description (the query remains easy
      // to override in the fixture for other packages).
      kbkiQuery: process.env.SPSE_FLOW3_QUALIFICATION_KBKI_QUERY === undefined
        ? (requiresKbki ? 'obat' : null)
        : process.env.SPSE_FLOW3_QUALIFICATION_KBKI_QUERY.trim() || null,
    },
    offerValidityDays: 90,
    offerDocument: {
      administrativeIndexes: [2],
      requirementIndexes: [0, 1, 3, 4, 5, 6],
      priceIndexes: [0, 1],
    },
    sdpNumber: '123',
    invitation: {
      place: 'Gedung LKPP',
      equipment: 'LAPTOP',
      attendees: 'SELURUH BOD',
    },
    provider: {
      query: process.env.SPSE_FLOW3_PROVIDER_QUERY || 'ANGSAE',
      index: Number(process.env.SPSE_FLOW3_PROVIDER_INDEX || 0),
    },
    documents: {
      sdp: documentPath,
      invitation: documentPath,
      minutes: documentPath,
    },
  };
}
