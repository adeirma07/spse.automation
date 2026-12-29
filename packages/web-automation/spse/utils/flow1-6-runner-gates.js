const FLOW_START_STATUSES = Object.freeze({
  2: Object.freeze(['SENT_TO_UKPBJ', 'SENT_TO_POKJA']),
  3: Object.freeze([
    'SENT_TO_POKJA',
    'POKJA_1_APPROVED',
    'POKJA_2_APPROVED',
    'POKJA_APPROVED',
  ]),
  4: Object.freeze(['POKJA_APPROVED', 'ACCEPTED_BY_PROVIDER']),
  5: Object.freeze([
    'ACCEPTED_BY_PROVIDER',
    'FLOW5_PROVIDER_QUESTIONS_SENT',
    'FLOW5_EXPLANATION_COMPLETED',
  ]),
  6: Object.freeze([
    'FLOW5_EXPLANATION_COMPLETED',
    'FLOW6_QUALIFICATION_SENT',
    'FLOW6_OFFER_LETTER_SENT',
    'FLOW6_TECHNICAL_SENT',
    'FLOW6_PRICE_SAVED',
    'FLOW6_SUBMISSION_COMPLETED',
  ]),
});

const STATUS_TO_RESUME_FLOW = new Map([
  ['SENT_TO_UKPBJ', 2],
  ['SENT_TO_POKJA', 3],
  ['POKJA_1_APPROVED', 3],
  ['POKJA_2_APPROVED', 3],
  ['POKJA_APPROVED', 4],
  ['ACCEPTED_BY_PROVIDER', 5],
  ['FLOW5_PROVIDER_QUESTIONS_SENT', 5],
  ['FLOW5_EXPLANATION_COMPLETED', 6],
  ['FLOW6_QUALIFICATION_SENT', 6],
  ['FLOW6_OFFER_LETTER_SENT', 6],
  ['FLOW6_TECHNICAL_SENT', 6],
  ['FLOW6_PRICE_SAVED', 6],
]);

export const FLOW6_SPEC_BATCHES = Object.freeze([
  Object.freeze(['spse/tests/e2e/flow6-qualification.spec.js']),
  Object.freeze(['spse/tests/e2e/flow6-offer.spec.js']),
]);

export function resolveResumeFlow(status) {
  if (status === 'FLOW6_SUBMISSION_COMPLETED') return null;
  const flow = STATUS_TO_RESUME_FLOW.get(status);
  if (!flow) {
    throw new Error(
      `Status manifest ${status || '-'} tidak dapat di-resume oleh Flow 1-6.`
    );
  }
  return flow;
}

export function assertFlowStartStatus(flowNumber, status) {
  const allowedStatuses = FLOW_START_STATUSES[flowNumber];
  if (!allowedStatuses) {
    throw new Error(
      `Validasi boundary hanya tersedia untuk Flow 2-6, aktual ${flowNumber}.`
    );
  }
  if (!allowedStatuses.includes(status)) {
    throw new Error(
      `Flow ${flowNumber} tidak boleh dimulai dari status ${status || '-'}. `
      + `Status yang diizinkan: ${allowedStatuses.join(', ')}. Gunakan `
      + '--resume untuk memilih boundary otomatis.'
    );
  }
  return status;
}

export function usesTrainingSession(from, to) {
  return from <= 6 && to >= 4;
}
