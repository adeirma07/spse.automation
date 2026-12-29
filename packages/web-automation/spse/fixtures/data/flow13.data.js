import { isNamedTrainingSession } from '../../utils/training-session-id.js';
import { getFlowScheduleStage } from '../../utils/procurement-schedule-stages.js';

function optionalText(value) {
  const normalized = String(value || '').trim();
  return normalized || undefined;
}

function privateSession(value) {
  if (isNamedTrainingSession(value)) return value;
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 30 || normalized > 39) {
    throw new Error('Sesi Flow 13 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

/**
 * Data SPP sengaja dipisahkan dari Page Object. Nilai dapat diubah oleh QA
 * melalui environment tanpa mengubah selector atau alur mutation.
 */
export function createFlow13Data(overrides = {}, environment = process.env) {
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
        ?? optionalText(environment.SPSE_TRAINING_SESSION_ID)
        ?? environment.SPSE_FLOW13_SESSION
        ?? 'QA_Reza'
    ),
    ppkOrganization: optionalText(
      overrides.ppkOrganization
        ?? environment.SPSE_FLOW10_PPK_ORGANIZATION
    ) || 'DINAS PERHUBUNGAN',
    // SPP berada pada tahap e-Kontrak yang sama dengan Flow 11 di kalender
    // SPSE; nomor Flow 13 hanya penamaan coverage internal setelah SSKK.
    stageName: getFlowScheduleStage(11, 'contractSigning').name,
    sppNumber: optionalText(
      overrides.sppNumber ?? environment.SPSE_EKONTRAK_SPP_NUMBER
    ) || 'SPK/PL/360119/IX/2026',
    sppDate: optionalText(
      overrides.sppDate ?? environment.SPSE_EKONTRAK_SPP_DATE
    ) || '16-09-2026',
    providerRepresentative: optionalText(
      overrides.providerRepresentative
        ?? environment.SPSE_EKONTRAK_PROVIDER_REPRESENTATIVE
    ) || `Direktur ${environment.SPSE_PROVIDER_DISPLAY_NAME || 'ANGSAE BARU'}`,
    providerRepresentativeTitle: optionalText(
      overrides.providerRepresentativeTitle
        ?? environment.SPSE_EKONTRAK_PROVIDER_REPRESENTATIVE_TITLE
    ) || 'Direktur',
    receivedDate: optionalText(
      overrides.receivedDate ?? environment.SPSE_EKONTRAK_SPP_RECEIVED_DATE
    ) || '16-09-2026',
    completionTime: optionalText(
      overrides.completionTime ?? environment.SPSE_EKONTRAK_SPP_COMPLETION_TIME
    ) || '30',
    completionDate: optionalText(
      overrides.completionDate ?? environment.SPSE_EKONTRAK_SPP_COMPLETION_DATE
    ) || '16-10-2026',
    shippingAddress: optionalText(
      overrides.shippingAddress ?? environment.SPSE_EKONTRAK_SPP_SHIPPING_ADDRESS
    ) || 'DINAS KESEHATAN',
    city: optionalText(
      overrides.city ?? environment.SPSE_EKONTRAK_SPP_CITY
    ) || 'Cirebon',
  });
}

export const flow13Data = createFlow13Data();
