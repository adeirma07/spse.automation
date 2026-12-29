import { assertEvaluationStageCapabilities } from './evaluation-stage-capabilities.js';

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} wajib tersedia untuk Flow 9.`);
  }
  return value.trim();
}

function normalizedIdentity(value) {
  return requiredText(value, 'Identitas').toLocaleLowerCase('id-ID');
}

export function resolveFlow9Provider(manifest, configuredProvider) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Manifest wajib tersedia untuk menentukan Penyedia Flow 9.');
  }
  const identities = [
    ['Penyedia penerima paket', manifest.acceptedByProvider],
    ['Penyedia Flow 7', manifest.flow7Provider],
    ['Penyedia Flow 8', manifest.flow8Provider],
  ].map(([label, value]) => [label, requiredText(value, label)]);
  const expected = identities[0][1];
  for (const [label, identity] of identities.slice(1)) {
    if (normalizedIdentity(identity) !== normalizedIdentity(expected)) {
      throw new Error(
        `${label} "${identity}" berbeda dari Penyedia paket "${expected}".`
      );
    }
  }
  const configured = typeof configuredProvider === 'string'
    ? configuredProvider.trim()
    : '';
  if (configured
    && normalizedIdentity(configured) !== normalizedIdentity(expected)) {
    throw new Error(
      `Penyedia Flow 9 "${configured}" berbeda dari Penyedia manifest `
      + `"${expected}".`
    );
  }
  return expected;
}

export function resolveFlow9Approvers(
  environment,
  approverIndexes = [1, 2, 3]
) {
  if (!Array.isArray(approverIndexes)
    || approverIndexes.length !== 3
    || new Set(approverIndexes).size !== 3) {
    throw new Error('Flow 9 membutuhkan tepat tiga index Pokja yang unik.');
  }
  const approvers = approverIndexes.map((index) => {
    const username = requiredText(
      environment[`SPSE_POKJA_${index}_USERNAME`],
      `Username Pokja ${index}`
    );
    const password = requiredText(
      environment[`SPSE_POKJA_${index}_PASSWORD`],
      `Password Pokja ${index}`
    );
    return Object.freeze({
      index,
      username,
      password,
    });
  });
  const uniqueUsernames = new Set(
    approvers.map(({ username, }) => normalizedIdentity(username))
  );
  if (uniqueUsernames.size !== approvers.length) {
    throw new Error('Ketiga akun Pokja Flow 9 wajib memakai username unik.');
  }
  return Object.freeze(approvers);
}

export function validateFlow9WinnerState(state, expectedActors = []) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('State pemenang Flow 9 wajib berupa object.');
  }
  if (!state.providerVisible || !state.winnerCandidateSelected) {
    throw new Error('Provider belum terbukti sebagai pemenang pada kolom P.');
  }
  if (!Array.isArray(state.approvals) || state.approvals.length !== 3) {
    throw new Error(
      'Persetujuan Flow 9 harus berisi tepat 3 anggota Pokja; ditemukan '
      + `${state.approvals?.length ?? 0}.`
    );
  }
  const actorNames = state.approvals.map(({ approvalId, memberName, }) => (
    requiredText(approvalId || memberName, 'Nama anggota Pokja')
  ));
  if (new Set(actorNames.map(normalizedIdentity)).size !== 3) {
    throw new Error('Nama anggota Pokja pada persetujuan wajib unik.');
  }
  const invalidApproval = state.approvals.find(({ approved, rejected, }) => (
    approved !== true || rejected === true
  ));
  if (invalidApproval) {
    throw new Error('Seluruh tiga anggota Pokja wajib berstatus Setuju.');
  }
  if (expectedActors.length > 0) {
    if (expectedActors.length !== 3
      || new Set(expectedActors.map(normalizedIdentity)).size !== 3) {
      throw new Error('Evidence login harus berisi tepat tiga aktor Pokja unik.');
    }
    const actualSet = new Set([
      ...actorNames,
      ...state.approvals.map(({ memberName }) => requiredText(memberName, 'Nama anggota Pokja')),
    ].map(normalizedIdentity));
    const missingActors = expectedActors.filter(
      (actor) => !actualSet.has(normalizedIdentity(actor))
    );
    if (missingActors.length > 0) {
      throw new Error(
        'Aktor Pokja tidak ditemukan pada tabel persetujuan: '
        + `${missingActors.join(', ')}.`
      );
    }
  }
  return true;
}

export function assertFlow9Evidence({
  provider,
  winnerOrder,
  capabilityEvidence,
  winnerState,
  approvalActors,
}) {
  requiredText(provider, 'Penyedia pemenang');
  if (!Number.isSafeInteger(winnerOrder) || winnerOrder <= 0) {
    throw new Error('Urutan pemenang wajib berupa bilangan bulat positif.');
  }
  if (capabilityEvidence) {
    assertEvaluationStageCapabilities(capabilityEvidence);
  } else if (!winnerState?.persisted) {
    throw new Error(
      'Evidence kapabilitas Flow 9 wajib tersedia sebelum mutasi pemenang.'
    );
  }
  validateFlow9WinnerState(winnerState, approvalActors);
  return true;
}

export function isFlow9Unchanged(manifest, current) {
  if (manifest.status !== 'FLOW9_WINNER_SET') return false;
  try {
    assertFlow9Evidence(current);
  } catch {
    return false;
  }
  return manifest.procurementPackageId === current.procurementPackageId
    && normalizedIdentity(manifest.flow9Provider)
      === normalizedIdentity(current.provider)
    && manifest.flow9WinnerOrder === current.winnerOrder
    && manifest.flow9Evidence?.persisted?.persisted === true
    && (!manifest.flow9CapabilityEvidence
      || manifest.flow9CapabilityEvidence.stage === 'winnerSelection');
}
