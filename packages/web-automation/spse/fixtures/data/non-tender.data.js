import path from 'path';
import { fileURLToPath } from 'url';
import {
  formatPackageSequence,
  nextPackageSequence,
} from '../../utils/package-name-sequence.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const documentPath = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);
const supportedSelectionMethods = [
  'Pengadaan Langsung',
  'Penunjukan Langsung',
];

const procurementTypeLabels = {
  'Pengadaan Barang': 'Pengadaan Barang',
  'Pekerjaan Konstruksi': 'Pekerjaan Konstruksi',
  'Jasa Konsultasi': 'Jasa Konsultansi',
  'Jasa Konsultansi': 'Jasa Konsultansi',
  'Jasa Lainnya': 'Jasa Lainnya',
};

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} wajib berupa string yang tidak kosong.`);
  }
  return value.trim();
}

function validateKbkiItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('kbkiItems wajib berupa array dengan minimal satu item HPS.');
  }
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`kbkiItems[${index}] wajib berupa object.`);
    }
    if (!Number.isFinite(item.harga) || item.harga <= 0) {
      throw new Error(`kbkiItems[${index}].harga wajib berupa number positif.`);
    }
    return {
      jenisBarang: requireText(
        item.jenisBarang,
        `kbkiItems[${index}].jenisBarang`
      ),
      satuan: requireText(item.satuan, `kbkiItems[${index}].satuan`),
      harga: item.harga,
      keterangan: requireText(
        item.keterangan,
        `kbkiItems[${index}].keterangan`
      ),
      query: requireText(item.query, `kbkiItems[${index}].query`),
      selectText: requireText(
        item.selectText,
        `kbkiItems[${index}].selectText`
      ),
    };
  });
}

export function createNonTenderTestData({
  metodeLabel = 'Penunjukan Langsung',
  jenisPengadaanLabel = 'Pekerjaan Konstruksi',
  satkerQuery = 'DINAS PERUMAHAN RAKYAT DAN KAWASAN PERMUKIMAN',
  rupName = 'Belanja Jasa Survey Kajian Potensi Parkir di Wilayah Kota Cirebon',
  rupIndex = 1,
  rupId = null,
  minimumPagu = null,
  tahun = '2026',
  loginOrganization = 'DINAS PERHUBUNGAN',
  loginWorkUnit = null,
  kbkiItems,
  preparationDocument = documentPath,
  notaDinasDocument = documentPath,
  requiresKbki = null,
  runId,
} = {}) {
  if (!supportedSelectionMethods.includes(metodeLabel)) {
    throw new Error(
      `Metode pemilihan tidak didukung fixture: ${metodeLabel}`
    );
  }
  const normalizedProcurementType = procurementTypeLabels[
    jenisPengadaanLabel
  ];
  if (!normalizedProcurementType) {
    throw new Error(
      `Jenis pengadaan tidak didukung fixture: ${jenisPengadaanLabel}`
    );
  }

  if (!Number.isInteger(rupIndex) || rupIndex < 1) {
    throw new Error('rupIndex harus berupa urutan RUP mulai dari 1.');
  }
  if (minimumPagu !== null
    && (!Number.isFinite(minimumPagu) || minimumPagu < 0)) {
    throw new Error('minimumPagu harus berupa angka non-negatif atau null.');
  }
  if (requiresKbki !== null && typeof requiresKbki !== 'boolean') {
    throw new Error('requiresKbki harus berupa boolean atau null.');
  }
  const normalizedRequiresKbki = requiresKbki
    ?? normalizedProcurementType !== 'Pengadaan Barang';

  const normalizedSatker = requireText(satkerQuery, 'satkerQuery');
  const normalizedLoginOrganization = requireText(
    loginOrganization,
    'loginOrganization'
  );
  const normalizedLoginWorkUnit = loginWorkUnit === null
    ? null
    : requireText(loginWorkUnit, 'loginWorkUnit');
  const normalizedYear = requireText(tahun, 'tahun');
  const normalizedRunId = runId === undefined
    ? undefined
    : requireText(runId, 'runId');
  const normalizedPreparationDocument = requireText(
    preparationDocument,
    'preparationDocument'
  );
  const normalizedNotaDinasDocument = requireText(
    notaDinasDocument,
    'notaDinasDocument'
  );
  if (rupName !== null && (typeof rupName !== 'string' || !rupName.trim())) {
    throw new Error('rupName harus berupa string tidak kosong atau null.');
  }

  const configuredKbkiItems = kbkiItems || [
    {
      jenisBarang: 'pipa',
      satuan: 'pcs',
      harga: 1_000_000,
      keterangan: 'Pipa',
      query: 'pipa',
      selectText: 'Pipa/ slang kain',
    },
    {
      jenisBarang: 'selang kain',
      satuan: 'pcs',
      harga: 1_000_000,
      keterangan: 'Selang kain',
      query: 'pipa',
      selectText: 'Pipa/ slang kain',
    },
  ];

  const normalizedKbkiItems = validateKbkiItems(configuredKbkiItems);

  let generatedSequence;
  return {
    selection: {
      tahun: normalizedYear,
      satkerQuery: normalizedSatker,
      loginOrganization: normalizedLoginOrganization,
      loginWorkUnit: normalizedLoginWorkUnit,
      metodeLabel,
      jenisPengadaanLabel: normalizedProcurementType,
      rupName: rupName?.trim() || null,
      rupIndex,
      rupId,
      minimumPagu,
    },
    package: {
      createName: () => {
        generatedSequence ??= normalizedRunId && /^\d+$/.test(normalizedRunId)
          ? normalizedRunId
          : formatPackageSequence(nextPackageSequence());
        return `[REZA] ${generatedSequence}`;
      },
      kbkiItems: normalizedKbkiItems,
      requiresKbki: normalizedRequiresKbki,
    },
    documents: {
      preparation: normalizedPreparationDocument,
      supportingHps: normalizedPreparationDocument,
      notaDinasPpk: normalizedNotaDinasDocument,
    },
  };
}

/** Penunjukan Langsung: PPK -> Kepala UKPBJ -> Pokja Pemilihan. */
export function createPokjaDirectAppointmentData(overrides = {}) {
  const preproduction = process.env.ENV?.toUpperCase() === 'PREPRODUCTION';
  const configured = preproduction || Boolean(process.env.SPSE_ENV_FILE);
  const explicitRupId = process.env.SPSE_RUP_ID?.trim() || null;
  const explicitRupName = process.env.SPSE_RUP_NAME?.trim() || null;
  const explicitSatker = process.env.SPSE_RUP_SATKER?.trim() || null;
  const explicitJenis = process.env.SPSE_JENIS_PENGADAAN?.trim() || null;
  const explicitHpsRaw = process.env.SPSE_HPS_VALUE?.trim() || '';
  const explicitMinPaguRaw = process.env.SPSE_MINIMUM_PAGU?.trim() || '';
  const hasExplicitTarget = Boolean(explicitRupId || explicitHpsRaw);

  if (process.env.SPSE_ENV_FILE && process.env.SPSE_PACKAGE_OAP === 'true'
    && !explicitRupId) {
    throw new Error('Profil OAP memerlukan SPSE_RUP_ID hasil verifikasi satker, metode, dan pagu sebelum Flow 1.');
  }
  if (configured && !explicitHpsRaw) {
    throw new Error('Isi SPSE_HPS_VALUE sesuai pagu RUP preproduction sebelum E2E.');
  }
  const hps = explicitHpsRaw ? Number(explicitHpsRaw) : 10_000_000_000;
  const minimumPagu = explicitMinPaguRaw
    ? Number(explicitMinPaguRaw)
    : ((configured || hasExplicitTarget) ? 0 : 10_000_000_000);
  return createNonTenderTestData({
    loginWorkUnit: process.env.SPSE_PPK_WORK_UNIT?.trim() || (configured ? 'DINAS PENDIDIKAN' : null),
    satkerQuery: explicitSatker || (configured ? undefined : 'DINAS KESEHATAN'),
    loginOrganization: process.env.SPSE_PPK_ORGANIZATION?.trim() || (configured ? undefined : 'DINAS PERHUBUNGAN'),
    metodeLabel: process.env.SPSE_METODE_PEMILIHAN?.trim() || 'Penunjukan Langsung',
    jenisPengadaanLabel: explicitJenis || (configured ? undefined : 'Pengadaan Barang'),
    rupId: explicitRupId,
    rupName: explicitRupName,
    rupIndex: (configured || explicitRupId) ? Number(process.env.SPSE_RUP_INDEX || 1) : 1,
    minimumPagu,
    requiresKbki: true,
    kbkiItems: [{
      jenisBarang: process.env.SPSE_HPS_DESCRIPTION || (preproduction ? 'Jasa Supervisi Bendungan Bener' : 'Pipa'),
      satuan: 'paket',
      harga: hps,
      keterangan: `Nilai HPS pengadaan Rp${hps}`,
      query: process.env.SPSE_HPS_KBKI_QUERY || (configured ? 'Jasa manajemen proyek untuk proyek konstruksi' : 'pipa'),
      selectText: process.env.SPSE_HPS_KBKI_DESCRIPTION || (configured ? 'Jasa manajemen proyek untuk proyek konstruksi' : 'Pipa/ slang kain'),
    }],
    ...overrides,
  });
}

/** Pengadaan Langsung: PPK -> Pejabat Pengadaan (tanpa Kepala UKPBJ/Pokja). */
export function createProcurementOfficerDirectProcurementData(
  environment = process.env,
  overrides = {}
) {
  return createNonTenderTestData({
    satkerQuery: 'DINAS KESEHATAN',
    loginOrganization: 'KOTA CIREBON',
    loginWorkUnit: 'DINAS PERHUBUNGAN',
    metodeLabel: 'Pengadaan Langsung',
    jenisPengadaanLabel: 'Pengadaan Barang',
    rupName: null,
    rupIndex: Number(environment.SPSE_PPK_PP_RUP_INDEX || 1),
    ...overrides,
  });
}

// Compatibility aliases for existing specs. New code should use the explicit
// names above so the two business routes cannot be confused during review.
export const createHealthGoodsDirectAppointmentData =
  createPokjaDirectAppointmentData;
export const createProcurementOfficerData =
  createProcurementOfficerDirectProcurementData;
