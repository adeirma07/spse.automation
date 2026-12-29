const PRIVATE_SESSION_MIN = 30;
const PRIVATE_SESSION_MAX = 39;

export function buildFlow7CanaryMatrix() {
  return Object.freeze([
    Object.freeze({
      id: 'baseline-live',
      sessionNumber: PRIVATE_SESSION_MIN,
      providerMode: 'manifest-exact',
      lifecycle: 'initial',
      expected: 'PASS_WITH_SERVER_READBACK',
      expectedRevisionDelta: 2,
    }),
    Object.freeze({
      id: 'upper-session-boundary',
      sessionNumber: PRIVATE_SESSION_MAX,
      providerMode: 'manifest-exact',
      lifecycle: 'initial',
      expected: 'PASS_WITH_SERVER_READBACK',
      expectedRevisionDelta: 2,
    }),
    Object.freeze({
      id: 'idempotent-rerun',
      sessionNumber: PRIVATE_SESSION_MIN,
      providerMode: 'manifest-exact',
      lifecycle: 'completed',
      expected: 'PASS_WITHOUT_MANIFEST_MUTATION',
      expectedRevisionDelta: 0,
    }),
    Object.freeze({
      id: 'provider-mismatch-negative',
      sessionNumber: PRIVATE_SESSION_MAX,
      providerMode: 'override-mismatch',
      lifecycle: 'completed',
      expected: 'REJECTED_BY_PREFLIGHT',
      expectedRevisionDelta: 0,
    }),
    Object.freeze({
      id: 'dom-contract-negative',
      sessionNumber: PRIVATE_SESSION_MIN,
      providerMode: 'manifest-exact',
      lifecycle: 'contract-fixture-mutated',
      expected: 'REJECTED_BEFORE_LIVE_MUTATION',
      expectedRevisionDelta: 0,
    }),
  ]);
}

export function assertFlow7CanaryCoverage(matrix) {
  const scenarios = Array.isArray(matrix) ? matrix : [];
  const requiredIds = [
    'baseline-live',
    'upper-session-boundary',
    'idempotent-rerun',
    'provider-mismatch-negative',
    'dom-contract-negative',
  ];
  const ids = new Set(scenarios.map(({ id, }) => id));
  for (const id of requiredIds) {
    if (!ids.has(id)) {
      throw new Error(`Canary Flow 7 belum mencakup skenario ${id}.`);
    }
  }
  for (const scenario of scenarios) {
    if (!Number.isInteger(scenario.sessionNumber)
      || scenario.sessionNumber < PRIVATE_SESSION_MIN
      || scenario.sessionNumber > PRIVATE_SESSION_MAX) {
      throw new Error(
        `Canary Flow 7 ${scenario.id} memakai sesi di luar 30-39.`
      );
    }
  }
  return true;
}
