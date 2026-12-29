import { isNamedTrainingSession } from '../../utils/training-session-id.js';
import { getFlowScheduleStage } from '../../utils/procurement-schedule-stages.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultPaymentProof = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);

function privateSession(value) {
  if (isNamedTrainingSession(value)) return value;
  const normalized = Number(value);
  if (!Number.isInteger(normalized) || normalized < 30 || normalized > 39) {
    throw new Error('Sesi Flow 15 harus berupa bilangan bulat 30 sampai 39.');
  }
  return normalized;
}

function resolveStatus(value) {
  const normalized = String(value ?? '0').trim();
  const options = {
    '0': 'Selesai',
    '1': 'Pemutusan Kontrak',
    '2': 'Penghentian Kontrak',
  };
  if (!Object.hasOwn(options, normalized)) {
    throw new Error('Status Kontrak harus 0 (Selesai), 1 (Pemutusan Kontrak), atau 2 (Penghentian Kontrak).');
  }
  return {
    value: normalized,
    label: options[normalized]
  };
}

export function createFlow15Data(overrides = {}, environment = process.env) {
  const status = resolveStatus(
    overrides.statusValue ?? environment.SPSE_EKONTRAK_STATUS_VALUE ?? '0'
  );
  return Object.freeze({
    sessionNumber: privateSession(
      overrides.sessionNumber
        ?? environment.SPSE_TRAINING_SESSION_ID
        ?? environment.SPSE_FLOW15_SESSION
        ?? 'QA_Reza'
    ),
    ppkOrganization: String(
      overrides.ppkOrganization
        ?? environment.SPSE_FLOW10_PPK_ORGANIZATION
        ?? 'DINAS PERHUBUNGAN'
    ).trim(),
    stageName: getFlowScheduleStage(11, 'contractSigning').name,
    statusValue: status.value,
    statusLabel: status.label,
    paymentDate: String(
      overrides.paymentDate
        ?? environment.SPSE_EKONTRAK_PAYMENT_DATE
        ?? '2026-09-11'
    ).trim(),
    paymentProofDocument: path.resolve(
      overrides.paymentProofDocument
        ?? environment.SPSE_EKONTRAK_PAYMENT_PROOF
        ?? defaultPaymentProof
    ),
  });
}

export const flow15Data = createFlow15Data();
