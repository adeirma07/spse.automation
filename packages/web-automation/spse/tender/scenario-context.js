import { accountFor } from './workflow.js';
import { TENDER_ACTORS } from './accounts.js';

export function tenderScenarioContext(scenario, environment = process.env) {
  return {
    scenarioId: scenario.id,
    accountSource: scenario.accountSource,
    uiMode: scenario.uiMode,
    organization: scenario.organization,
    workUnit: scenario.workUnit,
    rupWorkUnit: scenario.rupWorkUnit,
    rupId: scenario.rupId,
    rupName: scenario.rupName,
    rupYear: scenario.packageData.selection.tahun,
    hps: scenario.packageData.package.kbkiItems.reduce((sum, item) => sum + Number(item.harga), 0),
    pokjaTeam: scenario.pokjaTeam,
    accounts: Object.fromEntries(TENDER_ACTORS.map(actor => [actor, accountFor(actor, environment).username])),
    providerAccounts: (scenario.providerAccounts || []).map(provider => ({
      actor: provider.actor,
      username: accountFor(provider.actor, environment).username,
    })),
  };
}

export function assertTenderScenarioContext(state, scenario, environment = process.env) {
  if (!state) return;
  if (!state.scenarioContext) {
    if (scenario.accountSource === 'legacy') return; // Existing Cirebon checkpoint.
    throw new Error('Manifest lama belum terikat profil akun. Gunakan manifest Tender baru.');
  }
  const expected = tenderScenarioContext(scenario, environment);
  for (const [key, value] of Object.entries(expected)) {
    if (JSON.stringify(state.scenarioContext[key]) !== JSON.stringify(value)) {
      throw new Error(`Profil manifest Tender berbeda pada ${key}; jangan melanjutkan paket dengan profil lain.`);
    }
  }
}

export function assertTenderActiveProfile(text, actor, scenario) {
  if (actor !== 'ppk' && !/^pokja[123]$/.test(actor)) return true;
  const observed = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const expected = actor === 'ppk' ? ['PPK', scenario.workUnit].filter(Boolean)
    : [scenario.workUnit, scenario.pokjaMembers?.[Number(actor.slice(-1)) - 1]].filter(Boolean);
  const missing = expected.filter(value => !observed.includes(value.toLowerCase()));
  if (actor !== 'ppk' && !/pokja|anggota pokja pemilihan/i.test(observed)) missing.push('Anggota Pokja Pemilihan');
  if (missing.length) {
    throw new Error(
      `Persona ${actor === 'ppk' ? 'PPK' : actor} tidak cocok untuk Tender Cirebon; header aktif [${observed.slice(0, 400)}] tidak memuat ${missing.join(', ')}.`
    );
  }
  return true;
}
