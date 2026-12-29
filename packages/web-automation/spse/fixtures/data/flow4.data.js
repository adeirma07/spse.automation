import { isNamedTrainingSession } from '../../utils/training-session-id.js';
const DEFAULT_STAGE_NAME = 'Pemberian Penjelasan';
const ALLOWED_OVERRIDE_KEYS = new Set([
  'sessionNumber',
  'stageName',
]);

function readEnvironment(environment, key) {
  const value = environment[key];
  return typeof value === 'string' && value.trim()
    ? value.trim()
    : undefined;
}

function parseSessionNumber(value) {
  if (isNamedTrainingSession(value)) return value;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 9999) {
    throw new Error(
      'sessionNumber Flow 4 harus berupa bilangan bulat antara 1 dan 9999.'
    );
  }
  return parsed;
}

function parseStageName(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('stageName Flow 4 wajib berupa teks yang tidak kosong.');
  }
  return value.replace(/\s+/g, ' ').trim();
}

function validateOverrideKeys(overrides) {
  const unknownKeys = Object.keys(overrides).filter(
    (key) => !ALLOWED_OVERRIDE_KEYS.has(key)
  );
  if (unknownKeys.length > 0) {
    throw new Error(
      `Override Flow 4 tidak dikenali: ${unknownKeys.join(', ')}.`
    );
  }
}

/**
 * Flow 4 tidak menyimpan tanggal hard-coded. Tanggal sesi dibaca langsung
 * dari tahap paket yang dipilih saat test berjalan.
 */
export function createFlow4Data(overrides = {}, environment = process.env) {
  validateOverrideKeys(overrides);
  return {
    sessionNumber: parseSessionNumber(
      overrides.sessionNumber
      ?? readEnvironment(environment, 'SPSE_TRAINING_SESSION_ID')
        ?? readEnvironment(environment, 'SPSE_FLOW4_SESSION_NUMBER')
        ?? 25
    ),
    stageName: parseStageName(
      overrides.stageName
        ?? readEnvironment(environment, 'SPSE_FLOW4_STAGE_NAME')
        ?? DEFAULT_STAGE_NAME
    ),
  };
}

export const flow4Data = createFlow4Data();
