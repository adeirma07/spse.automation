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
    throw new Error('Sesi Flow 8 harus berupa bilangan bulat 30 sampai 39.');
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

export function createFlow8Data(overrides = {}, environment = process.env) {
  const providerQuery = optionalText(
    overrides.providerQuery ?? environment.SPSE_FLOW8_PROVIDER_QUERY
  ) || 'ANGSAE BARU';
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
      ?? environmentText(environment, 'SPSE_TRAINING_SESSION_ID')
      ?? environmentText(environment, 'SPSE_FLOW8_SESSION')
      ?? 30
    ),
    stageName: getFlowScheduleStage(8, 'negotiation').name,
    negotiationTime: optionalText(
      overrides.negotiationTime ?? environment.SPSE_FLOW8_NEGOTIATION_TIME
    ),
    providerQuery,
    // Harga per item sebelum pajak 11% yang dihitung oleh SPSE.
    finalItemPrice: positiveSafeInteger(
      overrides.finalItemPrice
        ?? environment.SPSE_FLOW8_FINAL_ITEM_PRICE
        ?? 8_500_000_000,
      'Harga negosiasi Flow 8'
    ),
  });
}

export const flow8Data = createFlow8Data();
