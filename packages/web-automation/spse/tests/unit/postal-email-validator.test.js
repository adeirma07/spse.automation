import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExpectedNonTenderEmails,
  doesPostalBodyMatchPackage,
  parsePostalTimestampMs,
} from '../../utils/postal-email-validator.js';

const baseEnv = {
  SPSE_PPK_USERNAME: 'spseppkmultisingle@mailnesia.com',
  SPSE_UKPBJ_USERNAME: 'spsekuppbjmm@mailnesia.com',
  SPSE_POKJA_1_USERNAME: 'spsepokjammm@mailnesia.com',
  SPSE_PP_USERNAME: 'spseppms@mailnesia.com',
  SPSE_PROVIDER_USERNAME: 'akunpengadaan23@mailnesia.com',
};

test('buildExpectedNonTenderEmails: Pengadaan Langsung PP menghasilkan 6 ekspektasi s/d Flow 13', () => {
  const manifest = {
    packageId: '01M79HXA9Y0KX82DFR0PG05NZQ',
    procurementPackageId: '01M79HXA9Y0KX82DFR0QJYP27S',
    metodePemilihan: 'Pengadaan Langsung',
    assignedRole: 'Pejabat Pengadaan',
    selectionOfficerType: 'PP',
    status: 'FLOW11_CONTRACT_INVITATION_SENT',
    flow13SppCompletedAt: '2026-11-13T05:10:51.450Z',
  };

  const expectations = buildExpectedNonTenderEmails(manifest, { environment: baseEnv });

  assert.deepEqual(
    expectations.map(item => [item.id, item.recipient]),
    [
      ['flow1_delegation_pp', 'spseppms@mailnesia.com'],
      ['flow3_reviu_dpp_undangan', 'spseppkmultisingle@mailnesia.com'],
      ['flow3_reviu_dpp_ba', 'spseppkmultisingle@mailnesia.com'],
      ['flow3_provider_invitation', 'akunpengadaan23@mailnesia.com'],
      ['flow7_proof_invitation', 'akunpengadaan23@mailnesia.com'],
      ['flow11_contract_invitation', 'akunpengadaan23@mailnesia.com'],
    ]
  );

  const providerRule = expectations.find(item => item.id === 'flow3_provider_invitation');
  assert.match(
    'Undangan Pengadaan Langsung - [QA][REZA][OAP] Paket PL',
    providerRule.subjectPattern
  );
  assert.doesNotMatch(
    'Undangan Penunjukan Langsung - [QA][REZA] Paket JL',
    providerRule.subjectPattern
  );
});

test('buildExpectedNonTenderEmails: Penunjukan Langsung UKPBJ–Pokja memakai rute delegasi UKPBJ, Pokja, dan Arahan Presiden', () => {
  const manifest = {
    packageId: '01M79N4BD4V2S9KJ3TT08NSVY2',
    procurementPackageId: '01M79N4BD4V2S9KJ3TT0D06BWW',
    metodePemilihan: 'Penunjukan Langsung',
    assignedRole: 'Kepala UKPBJ',
    isArahanPresiden: true,
    status: 'SENT_TO_POKJA',
  };

  const expectations = buildExpectedNonTenderEmails(manifest, { environment: baseEnv });

  assert.deepEqual(
    expectations.map(item => [item.id, item.recipient]),
    [
      ['flow1_delegation_ukpbj', 'spsekuppbjmm@mailnesia.com'],
      ['flow2_delegation_pokja', 'spsepokjammm@mailnesia.com'],
    ]
  );

  const fullStageFilter = buildExpectedNonTenderEmails(manifest, {
    environment: baseEnv,
    stages: ['flow3'],
  });
  assert.match(
    'Undangan Penunjukan Langsung Arahan Presiden - [QA][REZA][AP] Radiologi',
    fullStageFilter.find(item => item.id === 'flow3_provider_invitation').subjectPattern
  );
  assert.doesNotMatch(
    'Undangan Penunjukan Langsung - [QA][REZA] Non-AP',
    fullStageFilter.find(item => item.id === 'flow3_provider_invitation').subjectPattern
  );
});

test('doesPostalBodyMatchPackage mengenali ID paket pada teks maupun URL Undangan PL/JL', () => {
  const manifest = {
    packageId: '01M7A7XFZ3R67WWSZ2PNV93KWY',
    procurementPackageId: '01M7A7XFZ3R67WWSZ2PPR8TK28',
    packageName: '[QA][REZA] Paket Bahan Bakar',
  };

  const fromUrlOnlyHtml = `
    <p>Kepada: DANUREKSA SARANA CIPTA</p>
    <p>Nama Paket: [QA][REZA] Paket Bahan Bakar</p>
    <a href="https://pengadaan.eproc.dev/spse/nontender/01M7A7XFZ3R67WWSZ2PPR8TK28/pengumumanpl">Lihat Pengumuman</a>
  `;
  const urlMatch = doesPostalBodyMatchPackage(fromUrlOnlyHtml, manifest);
  assert.equal(urlMatch.matched, true);
  assert.equal(urlMatch.matchedId, '01M7A7XFZ3R67WWSZ2PPR8TK28');
  assert.equal(urlMatch.matchedName, true);

  const unrelatedHtml = '<p>Kode Paket: 01M70000000000000000000000</p>';
  assert.equal(doesPostalBodyMatchPackage(unrelatedHtml, manifest).matched, false);
});

test('parsePostalTimestampMs mem-parsing format Postal UTC dengan benar', () => {
  assert.equal(
    parsePostalTimestampMs('November 13, 2026 10:44'),
    Date.UTC(2026, 10, 13, 10, 44, 0, 0)
  );
  assert.equal(
    parsePostalTimestampMs('Nov 13, 2026 06:48'),
    Date.UTC(2026, 10, 13, 6, 48, 0, 0)
  );
  assert.equal(parsePostalTimestampMs('unknown'), null);
});

test('buildExpectedNonTenderEmails: pola subjek Preprod (LPSE) Kepala UKPBJ dan Undangan PL/JL cocok tanpa suffix nama', () => {
  const manifestUkpbj = {
    packageId: '01M7A7XFZ3R67WWSZ2PPR8TK28',
    procurementPackageId: '01M7A7XFZ3R67WWSZ2PPR8TK28',
    metodePemilihan: 'Penunjukan Langsung',
    assignedRole: 'Kepala UKPBJ',
    status: 'FLOW11_CONTRACT_INVITATION_SENT',
  };

  const expectationsUkpbj = buildExpectedNonTenderEmails(manifestUkpbj, {
    environment: baseEnv,
    stages: ['flow1', 'flow3'],
  });

  const ukpbjRule = expectationsUkpbj.find(item => item.id === 'flow1_delegation_ukpbj');
  assert.ok(ukpbjRule);
  assert.match('(LPSE) Pengumuman Delegasi Kepala UKPBJ', ukpbjRule.subjectPattern);
  assert.match('(LPSE) Pengumuman Delegasi UKPBJ', ukpbjRule.subjectPattern);

  const inviteRule = expectationsUkpbj.find(item => item.id === 'flow3_provider_invitation');
  assert.ok(inviteRule);
  assert.match('(LPSE) Undangan Penunjukan Langsung', inviteRule.subjectPattern);
  assert.match('Undangan Penunjukan Langsung - Paket Contoh', inviteRule.subjectPattern);
  assert.doesNotMatch('Undangan Penunjukan Langsung Arahan Presiden - Paket Contoh', inviteRule.subjectPattern);

  const expectationsPl = buildExpectedNonTenderEmails({
    ...manifestUkpbj,
    metodePemilihan: 'Pengadaan Langsung',
    assignedRole: 'Pejabat Pengadaan',
    selectionOfficerType: 'PP',
  }, {
    environment: baseEnv,
    stages: ['flow3'],
  });
  const plInvite = expectationsPl.find(item => item.id === 'flow3_provider_invitation');
  assert.ok(plInvite);
  assert.match('(LPSE) Undangan Pengadaan Langsung', plInvite.subjectPattern);
  assert.match('Undangan Pengadaan Langsung - Paket PL', plInvite.subjectPattern);
});
