import path from 'node:path';

const ACTOR_ENVIRONMENT = {
  procurementOfficer: {
    username: 'SPSE_PP_USERNAME',
    password: 'SPSE_PP_PASSWORD',
    displayName: 'SPSE_PP_DISPLAY_NAME',
    defaultDisplayName: 'SPSE TEST PP - Pokja Pemilihan',
    organization: 'SPSE_PP_ORGANIZATION',
    defaultOrganization: 'KOTA CIREBON',
    workUnit: 'SPSE_PP_WORK_UNIT',
    defaultWorkUnit: 'DINAS PERHUBUNGAN',
  },
  provider: {
    username: 'SPSE_PROVIDER_USERNAME',
    password: 'SPSE_PROVIDER_PASSWORD',
    legacyUsername: 'SPSE_SIT_USER_VENDOR',
    legacyPassword: 'SPSE_SIT_PASS_VENDOR',
    displayName: 'SPSE_PROVIDER_DISPLAY_NAME',
    defaultDisplayName: 'ANGSAE BARU',
  },
  pokjaOne: {
    username: 'SPSE_POKJA_1_USERNAME',
    password: 'SPSE_POKJA_1_PASSWORD',
    displayName: 'SPSE_POKJA_1_DISPLAY_NAME',
    defaultDisplayName: 'Pokja 1',
  },
};

function requireEnvironmentValue(environment, name, legacyName) {
  const value = environment[name]?.trim()
    || (legacyName ? environment[legacyName]?.trim() : undefined);
  if (!value) {
    throw new Error(`${name} wajib dikonfigurasi di environment.`);
  }
  return value;
}

export function loadActorConfig(actor, environment = process.env) {
  const fieldNames = ACTOR_ENVIRONMENT[actor];
  if (!fieldNames) {
    throw new Error(`Aktor SPSE tidak dikenal: ${actor}.`);
  }
  const config = {
    actor,
    username: requireEnvironmentValue(
      environment,
      fieldNames.username,
      fieldNames.legacyUsername
    ),
    password: requireEnvironmentValue(
      environment,
      fieldNames.password,
      fieldNames.legacyPassword
    ),
    displayName: environment[fieldNames.displayName]?.trim()
      || fieldNames.defaultDisplayName,
  };
  if (fieldNames.organization) {
    config.organization = environment[fieldNames.organization]?.trim()
      || fieldNames.defaultOrganization;
    config.workUnit = environment[fieldNames.workUnit]?.trim()
      || fieldNames.defaultWorkUnit;
  }
  return Object.freeze(config);
}

export function resolveWorkflowManifestPath(environment = process.env) {
  const configuredPath = requireEnvironmentValue(
    environment,
    'SPSE_PACKAGE_MANIFEST'
  );
  return path.resolve(configuredPath);
}
