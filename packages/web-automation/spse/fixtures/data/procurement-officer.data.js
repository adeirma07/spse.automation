import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const documentPath = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);

/**
 * Pengadaan Langsung: konfigurasi oleh satu Pejabat Pengadaan.
 * Fixture ini sengaja terpisah dari Penunjukan Langsung milik tiga Pokja.
 */
export function createProcurementOfficerConfigurationData(
  environment = process.env
) {
  return Object.freeze({
    business: {
      qualification: environment.SPSE_PP_BUSINESS_QUALIFICATION || 'Kecil',
      entityForm: environment.SPSE_PP_ENTITY_FORM || 'Badan Usaha',
      papuanOnly: false,
    },
    qualification: {
      source: 'KBLI',
      query: environment.SPSE_PP_CLASSIFICATION_QUERY || 'makan',
      classification: /10750\s*-\s*Industri Makanan/i,
      administrativeIndexes: [4],
      technicalIndexes: [],
      // Backend PP belum menandai KBKI sebagai wajib di UI, tetapi draft baru
      // hanya dianggap lengkap setelah sekurangnya satu komoditas tersimpan.
      kbkiQuery: environment.SPSE_PP_KBKI_QUERY || 'obat',
    },
    offer: {
      validityDays: 90,
      document: {
        administrativeIndexes: [2],
        requirementIndexes: [0, 1, 3, 4, 5, 6],
        priceIndexes: [0, 1],
      },
    },
    reviewInvitation: {
      start: environment.SPSE_PP_REVIEW_START || '01-09-2026 09:00',
      end: environment.SPSE_PP_REVIEW_END || '01-09-2026 12:00',
      place: 'Gedung LKPP',
      equipment: 'LAPTOP',
      attendees: 'SELURUH BOD',
    },
    provider: {
      query: environment.SPSE_FLOW3_PROVIDER_QUERY || 'ANGSAE',
      index: Number(environment.SPSE_FLOW3_PROVIDER_INDEX || 0),
    },
    documents: {
      surveyPrice: documentPath,
      invitation: documentPath,
      reviewMinutes: documentPath,
    },
  });
}
