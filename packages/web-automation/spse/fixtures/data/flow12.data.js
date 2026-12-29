import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const defaultDocument = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);

export function createFlow12Data(overrides = {}, environment = process.env) {
  const paymentMethod = overrides.paymentMethod
    ?? environment.SPSE_EKONTRAK_PAYMENT_METHOD
    ?? 'Sekaligus';
  if (!['Termin', 'Bulanan', 'Sekaligus'].includes(paymentMethod)) {
    throw new Error(`SPSE_EKONTRAK_PAYMENT_METHOD tidak didukung: ${paymentMethod}`);
  }
  const session = overrides.sessionNumber
    ?? (environment.SPSE_TRAINING_SESSION_ID?.trim() || undefined)
    ?? environment.SPSE_FLOW12_SESSION
    ?? 'QA_Reza';
  return Object.freeze({
    sessionNumber: /^\d+$/.test(String(session)) ? Number(session) : session,
    ppkOrganization: overrides.ppkOrganization
      ?? environment.SPSE_FLOW10_PPK_ORGANIZATION
      ?? 'DINAS PERHUBUNGAN',
    stageName: overrides.stageName || 'Penandatanganan Kontrak',
    paymentMethod,
    installments: overrides.installments ?? environment.SPSE_EKONTRAK_INSTALLMENTS,
    months: overrides.months ?? environment.SPSE_EKONTRAK_MONTHS,
    sskkDocument: path.resolve(
      overrides.sskkDocument
        ?? environment.SPSE_EKONTRAK_SSKK_DOCUMENT
        ?? defaultDocument
    ),
  });
}

export const flow12Data = createFlow12Data();
