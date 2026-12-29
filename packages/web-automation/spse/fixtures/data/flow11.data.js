import { isNamedTrainingSession } from '../../utils/training-session-id.js';
import { getFlowScheduleStage } from '../../utils/procurement-schedule-stages.js';

function optionalText(value) {
  const normalized = String(value || '').trim();
  return normalized || undefined;
}

function environmentText(environment, key) {
  return optionalText(environment[key]);
}

function privateSession(value) {
  if (isNamedTrainingSession(value)) return value;
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 30 || normalized > 39) {
    throw new Error('Sesi Flow 11 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

export function createFlow11Data(overrides = {}, environment = process.env) {
  const providerName = optionalText(environment.SPSE_PROVIDER_DISPLAY_NAME) || 'ANGSAE BARU';
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
      ?? environmentText(environment, 'SPSE_TRAINING_SESSION_ID')
      ?? environmentText(environment, 'SPSE_FLOW11_SESSION')
      ?? 30
    ),
    ppkOrganization: optionalText(
      overrides.ppkOrganization
        ?? environment.SPSE_FLOW10_PPK_ORGANIZATION
    ) || 'DINAS PERHUBUNGAN',
    stageName: getFlowScheduleStage(11, 'contractSigning').name,
    contractTime: optionalText(
      overrides.contractTime ?? environment.SPSE_FLOW11_CONTRACT_TIME
    ),
    contractNumber: overrides.contractNumber || environment.SPSE_FLOW11_CONTRACT_NUMBER || 'KONTRAK/PL/070/VIII/2026',
    contractDate: overrides.contractDate || environment.SPSE_FLOW11_CONTRACT_DATE || '31-08-2026',
    city: overrides.city || environment.SPSE_FLOW11_CITY || 'Cirebon',
    scope: overrides.scope
      || environment.SPSE_FLOW11_SCOPE
      || 'Pengadaan dan distribusi Belanja Obat-Obatan - Bahan Reagent untuk DINAS KESEHATAN sesuai spesifikasi teknis dan ketentuan dalam dokumen pemilihan.',
    ppkTitle: overrides.ppkTitle || 'Pejabat Pembuat Komitmen',
    ppkSkNumber: overrides.ppkSkNumber || environment.SPSE_FLOW11_PPK_SK_NUMBER || 'SK-PPK/070/VIII/2026',
    providerRepresentative: overrides.providerRepresentative
      || `Direktur ${providerName}`,
    providerRepresentativeTitle: overrides.providerRepresentativeTitle
      || 'Direktur',
    bankName: overrides.bankName || 'Bank Mandiri',
    bankAccount: overrides.bankAccount || '1234567890',
    bankAccountOwner: overrides.bankAccountOwner || providerName,
    pdnValue: overrides.pdnValue || '0',
    umkValue: overrides.umkValue || environment.SPSE_FLOW11_UMK_VALUE || '9.435.000.000,00',
    additionalInformation: overrides.additionalInformation
      || 'Kontrak Penunjukan Langsung; nilai kontrak mengikuti hasil negosiasi dan SPPBJ.',
    invitationStart: optionalText(
      overrides.invitationStart ?? environment.SPSE_FLOW11_INVITATION_START
    ),
    invitationEnd: optionalText(
      overrides.invitationEnd ?? environment.SPSE_FLOW11_INVITATION_END
    ),
    invitationPlace: overrides.invitationPlace
      || 'Ruang virtual SPSE untuk penandatanganan kontrak',
    invitationOnline: overrides.invitationOnline || 'true',
    invitationLink: optionalText(
      overrides.invitationLink ?? environment.SPSE_FLOW11_INVITATION_LINK
    ),
    invitationBring: overrides.invitationBring
      || 'Dokumen identitas dan dokumen asli perusahaan.',
    invitationAttend: overrides.invitationAttend
      || `Direktur ${providerName} dan Pejabat Pembuat Komitmen.`,
  });
}

export const flow11Data = createFlow11Data();
