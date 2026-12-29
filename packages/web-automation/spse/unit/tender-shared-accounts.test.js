import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenderWorkflowData } from '../fixtures/data/tender-workflow.data.js';
import {
  STAGES, accountFor, stageById
} from '../tender/workflow.js';
import { TENDER_ACTORS } from '../tender/accounts.js';
import {
  NATIVE_TENDER_STAGES, tenderPreflight, tenderStageRequirements
} from '../tender/preflight.js';
import {
  tenderScenarioContext, assertTenderScenarioContext, assertTenderActiveProfile
} from '../tender/scenario-context.js';
import { chooseTenderRup } from '../pom/paket/tender.page.js';

function profile() {
  const environment = {
    SPSE_TENDER_SCENARIO: 'cirebon-dishub',
    SPSE_BASE_URL: 'https://pengadaan.eproc.dev/spse/login',
    SPSE_PROVIDER_DISPLAY_NAME: 'Penyedia OAP',
    SPSE_TENDER_PROVIDER_DISPLAY_NAME: 'Penyedia Tender lama',
    SPSE_RUP_ID: '50391074',
    SPSE_RUP_NAME: 'RUP Non Tender OAP',
    SPSE_PACKAGE_MANIFEST: '/tmp/oap-package.json',
    SPSE_HPS_VALUE: '1500000000',
    SPSE_TENDER_PASSWORD: 'old-staff-password',
    SPSE_TENDER_PPK_USERNAME: 'old-tender@example.test',
  };
  for (const prefix of ['PPK', 'UKPBJ', 'POKJA_1', 'POKJA_2', 'POKJA_3', 'PROVIDER']) {
    environment[`SPSE_${prefix}_USERNAME`] = `${prefix.toLowerCase()}@example.test`;
    environment[`SPSE_${prefix}_PASSWORD`] = `test-${prefix}`;
  }
  return environment;
}

test('Tender memakai keenam identitas canonical dan tidak mengambil override akun Tender lama', () => {
  const environment = profile();
  const prefixes = ['PPK', 'UKPBJ', 'POKJA_1', 'POKJA_2', 'POKJA_3', 'PROVIDER'];
  TENDER_ACTORS.forEach((actor, index) => {
    const account = accountFor(actor, environment);
    assert.equal(account.username, environment[`SPSE_${prefixes[index]}_USERNAME`]);
    assert.equal(account.password, environment[`SPSE_${prefixes[index]}_PASSWORD`]);
  });
  delete environment.SPSE_PPK_PASSWORD;
  assert.throws(() => accountFor('ppk', environment), /SPSE_PPK_PASSWORD/);
  assert.throws(() => accountFor('pp', environment), /Aktor Tender tidak dikenal/);
});

test('Preset Cirebon memakai akun Dishub, RUP Tuparev, env pelatihan dan manifest baru', () => {
  const environment = {
    ...profile(),
    SPSE_TENDER_BASE_URL: 'https://pengadaan.eproc.dev/spse/'
  };
  const scenario = createTenderWorkflowData(environment);
  assert.equal(scenario.baseUrl, 'https://pengadaan.eproc.dev/spse/');
  assert.equal(scenario.organization, 'KOTA CIREBON');
  assert.equal(scenario.workUnit, 'DINAS PERHUBUNGAN');
  assert.equal(scenario.packageData.selection.satkerQuery, 'DINAS PEKERJAAN UMUM DAN TATA RUANG');
  assert.equal(scenario.packageData.selection.rupId, '66517344');
  assert.equal(scenario.packageData.selection.rupName, 'Revitalisasi Gapura Batas Kota (Tuparev)');
  assert.equal(scenario.packageData.selection.metodeLabel, 'Tender');
  assert.equal(scenario.providerName, 'Penyedia OAP');
  assert.equal(scenario.providerAccounts.length, 1);
  assert.deepEqual(scenario.offer.prices, { provider: 1900000 });
  assert.deepEqual(scenario.preparation.qualification.technicalIndexes, [1]);
  assert.equal(scenario.hpsItems.reduce((sum, item) => sum + Number(item.harga), 0), 2000000);
  assert.match(scenario.manifestFile, /cirebon-dishub-tender-new\.json$/);
  assert.notEqual(scenario.manifestFile, '/tmp/oap-package.json');
});

test('Preflight membedakan kesiapan awal dan E2E serta tidak mengeluarkan password', () => {
  const environment = profile();
  const report = tenderPreflight(createTenderWorkflowData(environment), environment);
  assert.equal(report.readyToStart, true);
  assert.equal(report.liveVerified, false);
  assert.equal(report.stages.find(stage => stage.id === 'preparation').ready, true);
  assert.equal(report.stages.find(stage => stage.id === 'offer1').ready, false);
  assert.match(report.stages.find(stage => stage.id === 'offer1').missing.join(' '), /Dua akun penyedia QA/);
  for (const value of Object.values(environment).filter(item => item.startsWith('test-'))) {
    assert.equal(JSON.stringify(report).includes(value), false);
  }
  environment.SPSE_POKJA_2_USERNAME = environment.SPSE_POKJA_1_USERNAME;
  assert.equal(tenderPreflight(createTenderWorkflowData(environment), environment).readyToStart, false);
  delete environment.SPSE_PROVIDER_PASSWORD;
  assert.equal(tenderPreflight(createTenderWorkflowData(environment), environment).actors.find(actor => actor.actor === 'provider').configured, false);
});

test('Tahap penawaran dapat memakai akun OAP penyedia kedua tanpa menyimpan sandi di fixture', () => {
  const environment = {
    ...profile(),
    SPSE_PROVIDER_2_USERNAME: 'provider2@example.test',
    SPSE_PROVIDER_2_PASSWORD: 'test-provider-2',
    SPSE_PROVIDER_2_DISPLAY_NAME: 'Penyedia QA Kedua',
  };
  const scenario = createTenderWorkflowData(environment);
  assert.deepEqual(scenario.providerAccounts.map(provider => [provider.actor, provider.displayName]), [
    ['provider', 'Penyedia OAP'],
    ['provider2', 'Penyedia QA Kedua'],
  ]);
  assert.equal(JSON.stringify(scenario).includes('test-provider-2'), false);
  assert.equal(accountFor('provider2', environment).username, 'provider2@example.test');
  assert.doesNotMatch(JSON.stringify(tenderPreflight(scenario, environment)), /test-provider-2/);
  assert.doesNotMatch(tenderStageRequirements(stageById('offer1'), scenario, environment).join(' '), /dua akun penyedia QA/);
});

test('Tender dapat mengisolasi tiga penyedia bernomor tanpa mengubah profil OAP umum', () => {
  const environment = {
    ...profile(),
    SPSE_TENDER_PROVIDER_USERNAME: 'akunpengadaan17@mailnesia.com',
    SPSE_TENDER_PROVIDER_PASSWORD: 'shared-provider-secret',
    SPSE_TENDER_PROVIDER_2_USERNAME: 'akunpengadaan18@mailnesia.com',
    SPSE_TENDER_PROVIDER_2_PASSWORD: 'shared-provider-secret',
    SPSE_TENDER_PROVIDER_3_USERNAME: 'akunpengadaan7@mailnesia.com',
    SPSE_TENDER_PROVIDER_3_PASSWORD: 'shared-provider-secret',
  };
  const scenario = createTenderWorkflowData(environment);
  assert.deepEqual(scenario.providerAccounts.map(provider => [provider.actor, provider.username]), [
    ['provider', 'akunpengadaan17@mailnesia.com'],
    ['provider2', 'akunpengadaan18@mailnesia.com'],
    ['provider3', 'akunpengadaan7@mailnesia.com'],
  ]);
  assert.equal(scenario.providerQualification.businessPermits, 'all');
  assert.equal(scenario.providerQualification.personnel, 'all');
  assert.equal(scenario.providerQualification.experience, 'all');
  assert.deepEqual(scenario.providerQualification.ongoingWork, []);
  assert.equal(scenario.providerQualification.equipment, 'all');
  assert.equal(scenario.providerQualification.otherRequirementFile.endsWith('/datatest.pdf'), true);
  assert.equal(NATIVE_TENDER_STAGES.includes('qualificationSubmission1'), true);
  assert.deepEqual(['provider', 'provider2', 'provider3'].map(actor => accountFor(actor, environment).username), [
    'akunpengadaan17@mailnesia.com',
    'akunpengadaan18@mailnesia.com',
    'akunpengadaan7@mailnesia.com',
  ]);
  assert.equal(environment.SPSE_PROVIDER_USERNAME, 'provider@example.test');
  assert.equal(NATIVE_TENDER_STAGES.includes('offer1'), true);
  assert.equal(NATIVE_TENDER_STAGES.includes('offer2'), true);
  assert.equal(NATIVE_TENDER_STAGES.includes('offer3'), true);
  const offerMissing = tenderStageRequirements(stageById('offer1'), scenario, environment).join(' ');
  assert.equal(offerMissing, '');
  assert.doesNotMatch(offerMissing, /APENDO|terenkripsi/);
  assert.doesNotMatch(offerMissing, /Nilai penawaran QA untuk provider belum tersedia/);
  assert.doesNotMatch(offerMissing, /Nilai penawaran QA untuk provider2/);
  assert.deepEqual(scenario.offer.prices, {
    provider: 1900000,
    provider2: 1850000,
    provider3: 1950000,
  });
  assert.doesNotMatch(offerMissing, /SPSE_TENDER_PROVIDER|Kredensial Tender provider/);
  const contractMissing = tenderStageRequirements(stageById('contract'), scenario, environment).join(' ');
  assert.match(contractMissing, /Nomor kontrak QA/);
  assert.doesNotMatch(contractMissing, /Nilai kontrak QA/);
  assert.doesNotMatch(contractMissing, /BYPASS_SIGNING/);
  assert.equal(JSON.stringify(scenario).includes('shared-provider-secret'), false);
});

test('Pengiriman kualifikasi penyedia menjadi checkpoint sebelum penawaran', () => {
  const clarificationIndex = STAGES.findIndex(stage => stage.id === 'clarification');
  assert.equal(STAGES[clarificationIndex + 1].id, 'qualificationSubmission1');
  assert.deepEqual(STAGES.slice(clarificationIndex + 1, clarificationIndex + 4).map(stage => stage.actor), [
    'provider', 'provider2', 'provider3'
  ]);
  assert.deepEqual(STAGES.slice(clarificationIndex + 4, clarificationIndex + 7).map(stage => stage.id), [
    'offer1', 'offer2', 'offer3'
  ]);
  assert.deepEqual(STAGES.slice(clarificationIndex + 4, clarificationIndex + 7).map(stage => stage.actor), [
    'provider', 'provider2', 'provider3'
  ]);
  const scenario = createTenderWorkflowData({
    ...profile(),
    SPSE_TENDER_PROVIDER_USERNAME: 'akunpengadaan17@mailnesia.com',
    SPSE_TENDER_PROVIDER_PASSWORD: 'shared-provider-secret',
    SPSE_TENDER_PROVIDER_2_USERNAME: 'akunpengadaan18@mailnesia.com',
    SPSE_TENDER_PROVIDER_2_PASSWORD: 'shared-provider-secret',
    SPSE_TENDER_PROVIDER_3_USERNAME: 'akunpengadaan7@mailnesia.com',
    SPSE_TENDER_PROVIDER_3_PASSWORD: 'shared-provider-secret',
  });
  const missing = tenderStageRequirements(stageById('qualificationSubmission1'), scenario, {
    ...profile(),
    SPSE_TENDER_PROVIDER_USERNAME: 'akunpengadaan17@mailnesia.com',
    SPSE_TENDER_PROVIDER_PASSWORD: 'shared-provider-secret',
    SPSE_TENDER_PROVIDER_2_USERNAME: 'akunpengadaan18@mailnesia.com',
    SPSE_TENDER_PROVIDER_2_PASSWORD: 'shared-provider-secret',
    SPSE_TENDER_PROVIDER_3_USERNAME: 'akunpengadaan7@mailnesia.com',
    SPSE_TENDER_PROVIDER_3_PASSWORD: 'shared-provider-secret',
  }).join(' ');
  assert.equal(missing, '');
  assert.doesNotMatch(missing, /Dua akun penyedia QA/);
});

test('Resume menolak perpindahan akun, satker, tim dan manifest lama pada mode bersama', () => {
  const environment = profile();
  const scenario = createTenderWorkflowData(environment);
  const state = { scenarioContext: tenderScenarioContext(scenario, environment) };
  assert.doesNotThrow(() => assertTenderScenarioContext(state, scenario, environment));
  assert.throws(() => assertTenderScenarioContext({}, scenario, environment), /manifest Tender baru/);
  for (const key of ['SPSE_PROVIDER_USERNAME', 'SPSE_TENDER_SATKER', 'SPSE_TENDER_POKJA_NAME']) {
    const changed = {
      ...environment,
      [key]: 'different'
    };
    assert.throws(() => assertTenderScenarioContext(state, createTenderWorkflowData(changed), changed), /Profil manifest Tender berbeda/);
  }
  assert.doesNotThrow(() => assertTenderScenarioContext({}, createTenderWorkflowData({}), {}));
});

test('login PPK Tender berhenti jika organisasi atau satker aktif berbeda dari Cirebon Dishub', () => {
  const scenario = createTenderWorkflowData(profile());
  assert.equal(
    assertTenderActiveProfile('Paris Yolanda - PPK - Kota Cirebon - DINAS PERHUBUNGAN', 'ppk', scenario),
    true
  );
  assert.throws(() => assertTenderActiveProfile(
    'Paris Yolanda - PPK - AKADEMI METROLOGI DAN INSTRUMENTASI',
    'ppk',
    scenario
  ), /Persona PPK tidak cocok/);
});

test('UI Tender baru mendukung PPK sampai pengumuman; persiapan Pokja wajib memiliki data QA lengkap', () => {
  const environment = {
    ...profile(),
    SPSE_UI_MODE: 'new'
  };
  const scenario = createTenderWorkflowData(environment);
  assert.equal(tenderPreflight(scenario, environment).readyToStart, true);
  assert.equal(tenderStageRequirements(stageById('ppk'), scenario, environment).length, 0);
  assert.equal(tenderStageRequirements(stageById('assignment'), scenario, environment).length, 0);
  assert.deepEqual(tenderStageRequirements(stageById('preparation'), scenario, environment), []);
  assert.equal(tenderStageRequirements(stageById('approval1'), scenario, environment).length, 0);
  assert.throws(() => createTenderWorkflowData({
    ...profile(),
    SPSE_TENDER_HPS_ITEMS: '{}'
  }), /array JSON/);
  const data = createTenderWorkflowData({
    ...profile(),
    SPSE_TENDER_RUP_ID: '12345678',
    SPSE_TENDER_SATKER: 'DINAS PERHUBUNGAN'
  });
  assert.equal(data.rupId, '12345678');
  assert.equal(data.packageData.selection.rupId, '12345678');
});

test('Pemilihan RUP bebas melewati pagu yang kurang; ID exact tidak boleh diganti atau ambigu', () => {
  const candidates = [
    {
      rupId: '12345678',
      text: 'Tender A',
      pagu: 1000000
    },
    {
      rupId: '22345678',
      text: 'Tender B',
      pagu: 2000000
    },
    {
      rupId: '32345678',
      text: 'Tender C',
      pagu: null
    },
  ];
  assert.equal(chooseTenderRup(candidates, { plannedHps: 2000000 }).rupId, '22345678');
  assert.throws(() => chooseTenderRup(candidates, {
    rupId: '12345678',
    plannedHps: 2000000
  }), /pagu cukup/);
  assert.throws(() => chooseTenderRup([...candidates, candidates[1]], {
    rupId: '22345678',
    plannedHps: 2000000
  }), /tepat satu/);
  assert.throws(() => chooseTenderRup([], { plannedHps: 2000000 }), /pagu cukup/);
  assert.throws(() => chooseTenderRup(candidates, { plannedHps: 0 }), /HPS Tender harus positif/);
});
