import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function getActorProfilesFilePath(repoRoot) {
  return path.resolve(repoRoot, 'packages/qa-cli/.local/actor-profiles.json');
}

function clean(value) {
  return String(value ?? '').trim();
}

function readRawProfiles(repoRoot) {
  const filePath = getActorProfilesFilePath(repoRoot);
  if (!fs.existsSync(filePath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(data?.profiles) ? data.profiles : [];
  } catch {
    return [];
  }
}

function writeRawProfiles(repoRoot, profiles) {
  const filePath = getActorProfilesFilePath(repoRoot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(
    tempPath,
    `${JSON.stringify({
      updatedAt: new Date().toISOString(),
      profiles,
    }, null, 2)}\n`,
    { mode: 0o600 }
  );
  fs.renameSync(tempPath, filePath);
  return filePath;
}

function normalizeCredentialBlock(input = {}, existing = {}, extraKeys = []) {
  const result = {
    username: clean(input.username),
    password: '',
  };
  if (input.password !== undefined && String(input.password) !== '') {
    result.password = String(input.password);
  } else if (!input.clearPassword && existing?.password) {
    result.password = String(existing.password);
  }
  for (const key of extraKeys) {
    result[key] = clean(input[key]);
  }
  return result;
}

function sanitizeCredentialBlock(block = {}, extraKeys = []) {
  const out = {
    username: clean(block.username),
    hasPassword: Boolean(block.password),
  };
  for (const key of extraKeys) {
    out[key] = clean(block[key]);
  }
  return out;
}

function sanitizeProfile(profile) {
  const actors = profile.actors || {};
  return {
    id: profile.id,
    name: profile.name,
    updatedAt: profile.updatedAt || null,
    actors: {
      ppk: sanitizeCredentialBlock(actors.ppk, ['organization', 'workUnit']),
      ukpbj: sanitizeCredentialBlock(actors.ukpbj, ['organization', 'displayName']),
      pokja: {
        teamName: clean(actors.pokja?.teamName),
        index: clean(actors.pokja?.index),
        organization: clean(actors.pokja?.organization),
        pokja1: sanitizeCredentialBlock(actors.pokja?.pokja1, ['displayName']),
        pokja2: sanitizeCredentialBlock(actors.pokja?.pokja2),
        pokja3: sanitizeCredentialBlock(actors.pokja?.pokja3),
      },
      provider: {
        ...sanitizeCredentialBlock(actors.provider, ['displayName']),
        provider2: sanitizeCredentialBlock(actors.provider?.provider2, ['displayName']),
        provider3: sanitizeCredentialBlock(actors.provider?.provider3, ['displayName']),
      },
      pp: sanitizeCredentialBlock(actors.pp, ['displayName', 'organization', 'workUnit']),
    },
  };
}

export function listActorProfiles(repoRoot) {
  return readRawProfiles(repoRoot)
    .map(sanitizeProfile)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getRawActorProfile(repoRoot, id) {
  if (!id) return null;
  return readRawProfiles(repoRoot).find((item) => item.id === id) || null;
}

export function saveActorProfile(repoRoot, payload) {
  const name = clean(payload?.name);
  if (!name) {
    throw new Error('Nama profil aktor wajib diisi.');
  }

  const profiles = readRawProfiles(repoRoot);
  const id = clean(payload?.id)
    || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    || crypto.randomBytes(4).toString('hex');
  const existing = profiles.find((item) => item.id === id);
  const prevActors = existing?.actors || {};
  const input = payload?.actors || {};

  const normalized = {
    id,
    name,
    updatedAt: new Date().toISOString(),
    actors: {
      ppk: normalizeCredentialBlock(input.ppk, prevActors.ppk, ['organization', 'workUnit']),
      ukpbj: normalizeCredentialBlock(input.ukpbj, prevActors.ukpbj, ['organization', 'displayName']),
      pokja: {
        teamName: clean(input.pokja?.teamName),
        index: clean(input.pokja?.index),
        organization: clean(input.pokja?.organization),
        pokja1: normalizeCredentialBlock(input.pokja?.pokja1, prevActors.pokja?.pokja1, ['displayName']),
        pokja2: normalizeCredentialBlock(input.pokja?.pokja2, prevActors.pokja?.pokja2),
        pokja3: normalizeCredentialBlock(input.pokja?.pokja3, prevActors.pokja?.pokja3),
      },
      provider: {
        ...normalizeCredentialBlock(input.provider, prevActors.provider, ['displayName']),
        provider2: normalizeCredentialBlock(input.provider?.provider2, prevActors.provider?.provider2, ['displayName']),
        provider3: normalizeCredentialBlock(input.provider?.provider3, prevActors.provider?.provider3, ['displayName']),
      },
      pp: normalizeCredentialBlock(input.pp, prevActors.pp, ['displayName', 'organization', 'workUnit']),
    },
  };

  const next = profiles.filter((item) => item.id !== id);
  next.push(normalized);
  writeRawProfiles(repoRoot, next);
  return sanitizeProfile(normalized);
}

export function deleteActorProfile(repoRoot, id) {
  const cleanId = clean(id);
  const profiles = readRawProfiles(repoRoot);
  const next = profiles.filter((item) => item.id !== cleanId);
  if (next.length === profiles.length) return false;
  writeRawProfiles(repoRoot, next);
  return true;
}

function mergeCreds(base = {}, override = {}, extraKeys = []) {
  const out = {
    username: clean(override.username) || clean(base.username),
    password: (override.password !== undefined && String(override.password) !== '')
      ? String(override.password)
      : (base.password ? String(base.password) : ''),
  };
  for (const key of extraKeys) {
    out[key] = clean(override[key]) || clean(base[key]);
  }
  return out;
}

export function buildActorEnvOverrides({
  profileActors = {},
  inlineActors = {},
  packageType = 'non-tender',
} = {}) {
  const env = {};
  const setIf = (key, value) => {
    const str = value === undefined || value === null ? '' : String(value).trim();
    if (str) env[key] = str;
  };
  const setSecretIf = (key, value) => {
    if (value !== undefined && value !== null && String(value) !== '') {
      env[key] = String(value);
    }
  };

  const ppk = mergeCreds(profileActors.ppk, inlineActors.ppk, ['organization', 'workUnit']);
  setIf('SPSE_PPK_USERNAME', ppk.username);
  setSecretIf('SPSE_PPK_PASSWORD', ppk.password);
  setIf('SPSE_PPK_ORGANIZATION', ppk.organization);
  setIf('SPSE_PPK_WORK_UNIT', ppk.workUnit);

  const ukpbj = mergeCreds(profileActors.ukpbj, inlineActors.ukpbj, ['organization', 'displayName']);
  setIf('SPSE_UKPBJ_USERNAME', ukpbj.username);
  setSecretIf('SPSE_UKPBJ_PASSWORD', ukpbj.password);
  setIf('SPSE_UKPBJ_ORGANIZATION', ukpbj.organization);
  setIf('SPSE_UKPBJ_DISPLAY_NAME', ukpbj.displayName);

  const pokjaBase = profileActors.pokja || {};
  const pokjaIn = inlineActors.pokja || {};
  setIf('SPSE_POKJA_NAME', clean(pokjaIn.teamName) || clean(pokjaBase.teamName));
  setIf('SPSE_POKJA_INDEX', clean(pokjaIn.index) || clean(pokjaBase.index));
  setIf('SPSE_POKJA_ORGANIZATION', clean(pokjaIn.organization) || clean(pokjaBase.organization));

  const p1 = mergeCreds(pokjaBase.pokja1, pokjaIn.pokja1, ['displayName']);
  setIf('SPSE_POKJA_1_USERNAME', p1.username);
  setSecretIf('SPSE_POKJA_1_PASSWORD', p1.password);
  setIf('SPSE_POKJA_1_DISPLAY_NAME', p1.displayName);

  const p2 = mergeCreds(pokjaBase.pokja2, pokjaIn.pokja2);
  setIf('SPSE_POKJA_2_USERNAME', p2.username);
  setSecretIf('SPSE_POKJA_2_PASSWORD', p2.password);

  const p3 = mergeCreds(pokjaBase.pokja3, pokjaIn.pokja3);
  setIf('SPSE_POKJA_3_USERNAME', p3.username);
  setSecretIf('SPSE_POKJA_3_PASSWORD', p3.password);

  const prov1 = mergeCreds(profileActors.provider, inlineActors.provider, ['displayName']);
  setIf('SPSE_PROVIDER_USERNAME', prov1.username);
  setSecretIf('SPSE_PROVIDER_PASSWORD', prov1.password);
  setIf('SPSE_PROVIDER_DISPLAY_NAME', prov1.displayName);
  setIf('SPSE_FLOW3_PROVIDER_QUERY', prov1.displayName);

  const prov2 = mergeCreds(profileActors.provider?.provider2, inlineActors.provider?.provider2, ['displayName']);
  setIf('SPSE_PROVIDER_2_USERNAME', prov2.username);
  setSecretIf('SPSE_PROVIDER_2_PASSWORD', prov2.password);
  setIf('SPSE_PROVIDER_2_DISPLAY_NAME', prov2.displayName);

  const prov3 = mergeCreds(profileActors.provider?.provider3, inlineActors.provider?.provider3, ['displayName']);
  setIf('SPSE_PROVIDER_3_USERNAME', prov3.username);
  setSecretIf('SPSE_PROVIDER_3_PASSWORD', prov3.password);
  setIf('SPSE_PROVIDER_3_DISPLAY_NAME', prov3.displayName);

  if (packageType === 'tender') {
    setIf('SPSE_TENDER_PROVIDER_USERNAME', prov1.username);
    setSecretIf('SPSE_TENDER_PROVIDER_PASSWORD', prov1.password);
    setIf('SPSE_TENDER_PROVIDER_DISPLAY_NAME', prov1.displayName);
    setIf('SPSE_TENDER_PROVIDER_2_USERNAME', prov2.username);
    setSecretIf('SPSE_TENDER_PROVIDER_2_PASSWORD', prov2.password);
    setIf('SPSE_TENDER_PROVIDER_2_DISPLAY_NAME', prov2.displayName);
    setIf('SPSE_TENDER_PROVIDER_3_USERNAME', prov3.username);
    setSecretIf('SPSE_TENDER_PROVIDER_3_PASSWORD', prov3.password);
    setIf('SPSE_TENDER_PROVIDER_3_DISPLAY_NAME', prov3.displayName);
  }

  const pp = mergeCreds(profileActors.pp, inlineActors.pp, ['displayName', 'organization', 'workUnit']);
  setIf('SPSE_PP_USERNAME', pp.username);
  setSecretIf('SPSE_PP_PASSWORD', pp.password);
  setIf('SPSE_PP_DISPLAY_NAME', pp.displayName);
  setIf('SPSE_PP_ORGANIZATION', pp.organization);
  setIf('SPSE_PP_WORK_UNIT', pp.workUnit);

  return env;
}

export function sanitizeEnvForPreview(env = {}) {
  const sanitized = {};
  for (const [key, value] of Object.entries(env)) {
    sanitized[key] = /PASSWORD|TOKEN|SECRET|KEY/i.test(key) ? '••••••••' : value;
  }
  return sanitized;
}
