// OAP and Tender share identities, not package/RUP/selection settings.
const OAP_ACTORS = Object.freeze({
  ppk: 'PPK',
  kuppbj: 'UKPBJ',
  pokja1: 'POKJA_1',
  pokja2: 'POKJA_2',
  pokja3: 'POKJA_3',
  provider: 'PROVIDER',
  provider2: 'PROVIDER_2',
  provider3: 'PROVIDER_3',
});

export const CIREBON_TENDER_SCENARIOS = Object.freeze([
  'cirebon-dishub',
  'cirebon-barang-1file',
  'cirebon-pasca-2file',
  'cirebon-pasca-1tahap',
  'cirebon-pasca-2tahap',
  'cirebon-pra-1file',
  'cirebon-pra-1tahap',
  'cirebon-2tahap',
  'cirebon-seleksi-2file',
]);

export function isCirebonTenderScenario(name = process.env.SPSE_TENDER_SCENARIO) {
  return CIREBON_TENDER_SCENARIOS.includes(name);
}

export function tenderAccountSource(environment = process.env) {
  const source = environment.SPSE_TENDER_ACCOUNT_SOURCE?.trim()
    || (isCirebonTenderScenario(environment.SPSE_TENDER_SCENARIO) ? 'oap' : 'legacy');
  if (!['legacy', 'oap'].includes(source)) {
    throw new Error('SPSE_TENDER_ACCOUNT_SOURCE harus legacy atau oap.');
  }
  return source;
}

export function oapTenderAccount(actor, environment = process.env) {
  const prefix = OAP_ACTORS[actor];
  if (!prefix) throw new Error(`Aktor Tender tidak dikenal: ${actor}.`);
  const numberedSuffix = actor === 'provider' ? '' : actor.replace('provider', '_');
  const tenderPrefix = `SPSE_TENDER_PROVIDER${numberedSuffix}`;
  const useTenderProvider = actor.startsWith('provider')
    && Boolean(environment.SPSE_TENDER_PROVIDER_USERNAME?.trim());
  const accountPrefix = useTenderProvider ? tenderPrefix : `SPSE_${prefix}`;
  const username = environment[`${accountPrefix}_USERNAME`]?.trim();
  const password = environment[`${accountPrefix}_PASSWORD`];
  if (!username || !password) {
    throw new Error(`SPSE_${prefix}_USERNAME dan SPSE_${prefix}_PASSWORD wajib tersedia dari profil OAP.`);
  }
  // Do not fall back to a shared staff password or an old Tender account.
  return {
    username,
    password
  };
}

// The second provider is optional for package preparation, but available to
// Tender offer stages that need independent supplier identities.
export const TENDER_ACTORS = Object.freeze(Object.keys(OAP_ACTORS).filter(actor => !['provider2', 'provider3'].includes(actor)));
