import { isNamedTrainingSession } from '../../utils/training-session-id.js';
import { getFlowScheduleStage } from '../../utils/procurement-schedule-stages.js';

function optionalText(value) {
  const normalized = String(value || '').trim();
  return normalized || undefined;
}

function environmentText(environment, key) {
  return optionalText(environment[key]);
}

function requiredText(value, label) {
  const normalized = optionalText(value);
  if (!normalized) throw new Error(`${label} Flow 10 wajib diisi.`);
  return normalized;
}

function privateSession(value) {
  if (isNamedTrainingSession(value)) return value;
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 30 || normalized > 39) {
    throw new Error('Sesi Flow 10 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

function nonNegativeIntegerText(value, label) {
  const normalized = requiredText(value, label);
  if (!/^\d+$/.test(normalized)) {
    throw new Error(`${label} Flow 10 harus berupa bilangan bulat non-negatif.`);
  }
  return normalized;
}

function nonNegativeDecimalText(value, label) {
  const normalized = requiredText(value, label);
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(normalized)) {
    throw new Error(`${label} Flow 10 harus berupa angka non-negatif.`);
  }
  return normalized;
}

export function createFlow10Data(overrides = {}, environment = process.env) {
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
      ?? environmentText(environment, 'SPSE_TRAINING_SESSION_ID')
      ?? environmentText(environment, 'SPSE_FLOW10_SESSION')
      ?? 30
    ),
    ppkOrganization: requiredText(
      overrides.ppkOrganization
        ?? environment.SPSE_FLOW10_PPK_ORGANIZATION
        ?? 'DINAS PERHUBUNGAN',
      'Organisasi PPK'
    ),
    announcementTime: optionalText(
      overrides.announcementTime
        ?? environment.SPSE_FLOW10_ANNOUNCEMENT_TIME
    ),
    stageName: getFlowScheduleStage(10, 'sppbj').name,
    sppbjTime: optionalText(
      overrides.sppbjTime ?? environment.SPSE_FLOW10_SPPBJ_TIME
    ),
    sppbjNumber: optionalText(
      overrides.sppbjNumber ?? environment.SPSE_FLOW10_SPPBJ_NUMBER
    ),
    date: optionalText(overrides.date ?? environment.SPSE_FLOW10_SPPBJ_DATE),
    attachmentDescription: requiredText(
      overrides.attachmentDescription
        ?? environment.SPSE_FLOW10_ATTACHMENT_DESCRIPTION
        ?? '1 berkas',
      'Deskripsi lampiran'
    ),
    city: requiredText(
      overrides.city ?? environment.SPSE_FLOW10_CITY ?? 'Cirebon',
      'Kota SPPBJ'
    ),
    ppkTitle: requiredText(
      overrides.ppkTitle
        ?? environment.SPSE_FLOW10_PPK_TITLE
        ?? 'Pejabat Pembuat Komitmen',
      'Jabatan PPK'
    ),
    satkerAddress: requiredText(
      overrides.satkerAddress
        ?? environment.SPSE_FLOW10_SATKER_ADDRESS
        ?? 'Jalan Siliwangi No. 84, Kota Cirebon',
      'Alamat satker'
    ),
    guaranteeValue: nonNegativeDecimalText(
      overrides.guaranteeValue
        ?? environment.SPSE_FLOW10_GUARANTEE_VALUE
        ?? '0,00',
      'Nilai jaminan'
    ),
    guaranteeDays: nonNegativeIntegerText(
      overrides.guaranteeDays
        ?? environment.SPSE_FLOW10_GUARANTEE_DAYS
        ?? '0',
      'Masa berlaku jaminan'
    ),
  });
}

export const flow10Data = createFlow10Data();
