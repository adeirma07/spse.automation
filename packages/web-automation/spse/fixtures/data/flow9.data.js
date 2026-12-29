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
    throw new Error('Sesi Flow 9 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

function positiveSafeInteger(value, label) {
  const normalized = Number(value);
  if (!Number.isSafeInteger(normalized) || normalized <= 0) {
    throw new Error(`${label} harus berupa bilangan bulat positif yang aman.`);
  }
  return normalized;
}

export function createFlow9Data(overrides = {}, environment = process.env) {
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
      ?? environmentText(environment, 'SPSE_TRAINING_SESSION_ID')
      ?? environmentText(environment, 'SPSE_FLOW9_SESSION')
      ?? 30
    ),
    stageName: getFlowScheduleStage(9, 'winnerDetermination').name,
    // Override opsional; tanpa env waktu diambil dari jadwal paket terpilih.
    winnerTime: optionalText(
      overrides.winnerTime ?? environment.SPSE_FLOW9_WINNER_TIME
    ),
    providerQuery: optionalText(
      overrides.providerQuery ?? environment.SPSE_FLOW9_PROVIDER_QUERY
    ),
    winnerOrder: positiveSafeInteger(
      overrides.winnerOrder ?? environment.SPSE_FLOW9_WINNER_ORDER ?? 1,
      'Urutan pemenang Flow 9'
    ),
    // Seluruh anggota Pokja wajib menyetujui sebelum pemenang menjadi final.
    approverIndexes: Object.freeze([1, 2, 3]),
  });
}

export const flow9Data = createFlow9Data();
