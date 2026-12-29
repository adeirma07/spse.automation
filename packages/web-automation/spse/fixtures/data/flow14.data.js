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
    throw new Error('Sesi Flow 14 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

export function createFlow14Data(overrides = {}, environment = process.env) {
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
        ?? optionalText(environment.SPSE_TRAINING_SESSION_ID)
        ?? environment.SPSE_FLOW14_SESSION
        ?? 'QA_Reza'
    ),
    ppkOrganization: optionalText(
      overrides.ppkOrganization ?? environment.SPSE_FLOW10_PPK_ORGANIZATION
    ) || 'DINAS PERHUBUNGAN',
    stageName: getFlowScheduleStage(11, 'contractSigning').name,
    signingOfficerTitle: optionalText(
      overrides.signingOfficerTitle
        ?? environment.SPSE_EKONTRAK_SIGNING_OFFICER_TITLE
    ) || 'Pejabat Pembuat Komitmen',
    providerRepresentative: optionalText(
      overrides.providerRepresentative
        ?? environment.SPSE_EKONTRAK_PROVIDER_REPRESENTATIVE
    ) || `Direktur ${environment.SPSE_PROVIDER_DISPLAY_NAME || 'ANGSAE BARU'}`,
    providerRepresentativeTitle: optionalText(
      overrides.providerRepresentativeTitle
        ?? environment.SPSE_EKONTRAK_PROVIDER_REPRESENTATIVE_TITLE
    ) || 'Direktur',
    bapNumber: optionalText(
      overrides.bapNumber ?? environment.SPSE_EKONTRAK_BAP_NUMBER
    ) || 'BAP/PL/070/IX/2026',
    bapDate: optionalText(
      overrides.bapDate ?? environment.SPSE_EKONTRAK_BAP_DATE
    ) || '16-09-2026',
    bastNumber: optionalText(
      overrides.bastNumber ?? environment.SPSE_EKONTRAK_BAST_NUMBER
    ) || 'BAST/PL/070/IX/2026',
    bastDate: optionalText(
      overrides.bastDate ?? environment.SPSE_EKONTRAK_BAST_DATE
    ) || '16-09-2026',
  });
}

export const flow14Data = createFlow14Data();
