import { isNamedTrainingSession } from '../../utils/training-session-id.js';
import { getFlowScheduleStage } from '../../utils/procurement-schedule-stages.js';

function optionalText(value) {
  const normalized = String(value || '').trim();
  return normalized || undefined;
}

function environmentText(environment, key) {
  const value = environment[key];
  return typeof value === 'string' && value.trim()
    ? value.trim()
    : undefined;
}

function privateSession(value) {
  if (isNamedTrainingSession(value)) return value;
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 30 || normalized > 39) {
    throw new Error('Sesi Flow 7 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

export function createFlow7Data(
  overrides = {},
  environment = process.env
) {
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
      ?? environmentText(environment, 'SPSE_TRAINING_SESSION_ID')
      ?? environmentText(environment, 'SPSE_FLOW7_SESSION_NUMBER')
      ?? 30
    ),
    evaluationTime: optionalText(
      overrides.evaluationTime
      ?? environment.SPSE_FLOW7_EVALUATION_TIME
    ),
    stageName: getFlowScheduleStage(7, 'qualificationProof').name,
    proofTime: optionalText(
      overrides.proofTime
      ?? environment.SPSE_FLOW7_PROOF_TIME
    ),
    providerQuery: optionalText(
      overrides.providerQuery
      ?? environment.SPSE_FLOW7_PROVIDER_QUERY
    ),
    vmsResult: 'TERBUKTI',
    invitation: Object.freeze({
      start: optionalText(
        overrides.invitation?.start
        ?? environment.SPSE_FLOW7_INVITATION_START
      ),
      end: optionalText(
        overrides.invitation?.end
        ?? environment.SPSE_FLOW7_INVITATION_END
      ),
      place: overrides.invitation?.place
        || environment.SPSE_FLOW7_INVITATION_PLACE
        || 'Kantor Dinas Kesehatan Kota Cirebon',
      mechanism: overrides.invitation?.mechanism || 'false',
      documents: overrides.invitation?.documents
        || 'Dokumen asli kualifikasi dan dokumen pendukung penawaran.',
      attendees: overrides.invitation?.attendees
        || 'Direktur/Penanggung jawab perusahaan penyedia.',
    }),
  });
}

export const flow7Data = createFlow7Data();
