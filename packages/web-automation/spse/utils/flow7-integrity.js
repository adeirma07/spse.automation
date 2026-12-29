import { assertEvaluationCompleted } from './evaluation-completion.js';
import { PACKAGE_STATUS } from './package-manifest.js';

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} wajib tersedia pada manifest Flow 7.`);
  }
  return value.trim();
}

export function getFlow7ResumableStatuses() {
  const statuses = Object.values(PACKAGE_STATUS);
  const minimumIndex = statuses.indexOf(
    PACKAGE_STATUS.FLOW6_SUBMISSION_COMPLETED
  );
  return statuses.slice(minimumIndex);
}

export function resolveFlow7Provider(manifest, configuredProvider) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Manifest wajib tersedia untuk menentukan Penyedia Flow 7.');
  }
  const acceptedProvider = requiredText(
    manifest.acceptedByProvider,
    'Penyedia yang menerima paket'
  );
  const configured = typeof configuredProvider === 'string'
    ? configuredProvider.trim()
    : '';
  if (configured && configured.localeCompare(
    acceptedProvider,
    undefined,
    {
      sensitivity: 'accent',
      usage: 'search',
    }
  ) !== 0) {
    throw new Error(
      `Penyedia Flow 7 "${configured}" berbeda dari Penyedia manifest `
      + `"${acceptedProvider}".`
    );
  }
  return acceptedProvider;
}

export function assertFlow7EvaluationPrerequisite(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Manifest wajib tersedia untuk boundary Evaluasi Flow 7.');
  }
  requiredText(
    manifest.flow7EvaluationValidatedAt,
    'Timestamp Evaluasi Flow 7'
  );
  const evidence = manifest.flow7EvaluationEvidence;
  if (!evidence || evidence.completed !== true) {
    throw new Error('Evaluasi Flow 7 belum ditandai selesai.');
  }
  assertEvaluationCompleted(evidence.sections);
  const schedule = manifest.flow7EvaluationSchedule;
  if (!schedule || schedule.stageNumber !== 3
    || schedule.stageKey !== 'evaluation'
    || schedule.packageId !== manifest.procurementPackageId) {
    throw new Error(
      'Evidence jadwal Evaluasi Flow 7 tidak cocok dengan Tahap 3 dan paket.'
    );
  }
  return true;
}
