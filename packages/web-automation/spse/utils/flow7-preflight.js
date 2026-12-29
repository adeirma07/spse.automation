import { createFlow7Data } from '../fixtures/data/flow7.data.js';
import { readPackageManifest } from './package-manifest.js';
import {
  assertFlow7EvaluationPrerequisite,
  getFlow7ResumableStatuses,
  resolveFlow7Provider,
} from './flow7-integrity.js';

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} wajib tersedia untuk preflight Flow 7.`);
  }
  return value.trim();
}

function validateBaseUrl(value) {
  const normalized = requiredText(value, 'Base URL SPSE');
  const parsed = new URL(normalized);
  if (parsed.protocol !== 'https:') {
    throw new Error('Base URL SPSE untuk Flow 7 wajib memakai HTTPS.');
  }
  return parsed.href;
}

export function runFlow7Preflight({
  manifestPath,
  sessionNumber,
  fromStage,
  environment = process.env,
  baseUrl,
}) {
  const flow7Data = createFlow7Data(
    { sessionNumber, },
    environment
  );
  const manifest = readPackageManifest(manifestPath, {
    allowedStatuses: getFlow7ResumableStatuses(),
    requiredFields: [
      'procurementPackageId',
      'acceptedByProvider',
    ],
  });
  const provider = resolveFlow7Provider(
    manifest,
    flow7Data.providerQuery
  );
  requiredText(environment.SPSE_POKJA_1_USERNAME, 'Username Pokja 1');
  requiredText(environment.SPSE_POKJA_1_PASSWORD, 'Password Pokja 1');
  const normalizedBaseUrl = validateBaseUrl(baseUrl);
  if (fromStage >= 4) {
    assertFlow7EvaluationPrerequisite(manifest);
  }
  return Object.freeze({
    baseUrl: normalizedBaseUrl,
    sessionNumber: flow7Data.sessionNumber,
    provider,
    procurementPackageId: manifest.procurementPackageId,
    status: manifest.status,
    revision: manifest.revision,
    evaluationPrerequisiteChecked: fromStage >= 4,
  });
}
