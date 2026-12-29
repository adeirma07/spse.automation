import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow9Data } from '../fixtures/data/flow9.data.js';
import {
  assertFlow9Evidence,
  isFlow9Unchanged,
  resolveFlow9Approvers,
  resolveFlow9Provider,
  validateFlow9WinnerState,
} from '../utils/flow9-integrity.js';

const capabilityEvidence = Object.freeze({
  stage: 'winnerSelection',
  missingCapabilities: [],
  capabilities: {
    winnerMinutesUpload: {
      available: true,
      controls: [],
    },
  },
});

function winnerState() {
  return {
    markerVisible: true,
    providerVisible: true,
    winnerCandidateSelected: true,
    persisted: true,
    approvals: ['Pokja A', 'Pokja B', 'Pokja C'].map((memberName) => ({
      memberName,
      approved: true,
      rejected: false,
    })),
  };
}

test('Flow 9 memakai sesi privat dan mendukung override tervalidasi', () => {
  const data = createFlow9Data({}, {
    SPSE_FLOW9_SESSION: '39',
    SPSE_FLOW9_PROVIDER_QUERY: 'PENYEDIA UJI',
    SPSE_FLOW9_WINNER_ORDER: '2',
  });
  assert.equal(data.sessionNumber, 39);
  assert.equal(data.providerQuery, 'PENYEDIA UJI');
  assert.equal(data.winnerOrder, 2);
  assert.throws(() => createFlow9Data({ sessionNumber: 25 }), /30 sampai 39/);
  for (const winnerOrder of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(
      () => createFlow9Data({ winnerOrder }),
      /bilangan bulat positif/
    );
  }
});

test('provider Flow 9 wajib konsisten sejak paket diterima sampai negosiasi', () => {
  const manifest = {
    acceptedByProvider: 'ANGSAE BARU',
    flow7Provider: 'ANGSAE BARU',
    flow8Provider: 'ANGSAE BARU',
  };
  assert.equal(resolveFlow9Provider(manifest), 'ANGSAE BARU');
  assert.throws(
    () => resolveFlow9Provider({
      ...manifest,
      flow8Provider: 'LAIN',
    }),
    /berbeda dari Penyedia paket/
  );
  assert.throws(
    () => resolveFlow9Provider(manifest, 'LAIN'),
    /berbeda dari Penyedia manifest/
  );
});

test('Flow 9 mewajibkan tiga credential Pokja yang lengkap dan unik', () => {
  const environment = Object.fromEntries([1, 2, 3].flatMap((index) => [
    [`SPSE_POKJA_${index}_USERNAME`, `pokja-${index}`],
    [`SPSE_POKJA_${index}_PASSWORD`, `secret-${index}`],
  ]));
  assert.equal(resolveFlow9Approvers(environment).length, 3);
  assert.throws(
    () => resolveFlow9Approvers({
      ...environment,
      SPSE_POKJA_3_USERNAME: 'pokja-2',
    }),
    /username unik/
  );
  assert.throws(
    () => resolveFlow9Approvers(environment, [1, 1, 2]),
    /tepat tiga index Pokja yang unik/
  );
});

test('winner state terminal mengikuti bintang P dan tiga approval aktor', () => {
  assert.equal(validateFlow9WinnerState(
    winnerState(),
    ['Pokja A', 'Pokja B', 'Pokja C']
  ), true);
  assert.equal(validateFlow9WinnerState({
    ...winnerState(),
    markerVisible: false,
  }), true);
  for (const invalidState of [
    {
      ...winnerState(),
      providerVisible: false,
    },
    {
      ...winnerState(),
      approvals: winnerState().approvals.slice(0, 1),
    },
    {
      ...winnerState(),
      approvals: winnerState().approvals.map((approval) => ({
        ...approval,
        memberName: 'Pokja A',
      })),
    },
  ]) {
    assert.throws(() => validateFlow9WinnerState(invalidState));
  }
});

test('evidence lengkap lolos dan rerun identik tidak menulis manifest', () => {
  const current = {
    procurementPackageId: 'package-1',
    provider: 'ANGSAE BARU',
    winnerOrder: 1,
    capabilityEvidence,
    winnerState: winnerState(),
    approvalActors: ['Pokja A', 'Pokja B', 'Pokja C'],
  };
  assert.equal(assertFlow9Evidence(current), true);
  assert.equal(isFlow9Unchanged({
    status: 'FLOW9_WINNER_SET',
    procurementPackageId: 'package-1',
    flow9Provider: 'ANGSAE BARU',
    flow9WinnerOrder: 1,
    flow9Evidence: { persisted: { persisted: true, }, },
    flow9CapabilityEvidence: capabilityEvidence,
  }, current), true);
  assert.equal(isFlow9Unchanged({
    status: 'FLOW9_WINNER_SET',
    procurementPackageId: 'package-2',
  }, current), false);
});

test('evidence terminal server dapat resume tanpa replay form', () => {
  const current = {
    procurementPackageId: 'package-1',
    provider: 'ANGSAE BARU',
    winnerOrder: 1,
    capabilityEvidence: null,
    winnerState: winnerState(),
    approvalActors: ['Pokja A', 'Pokja B', 'Pokja C'],
  };
  assert.equal(assertFlow9Evidence(current), true);
});

test('three same display names require distinct server approval IDs', () => {
  const state = winnerState();
  state.approvals = ['approval-a', 'approval-b', 'approval-c'].map(approvalId => ({
    approvalId,
    memberName: 'preprod spse',
    approved: true,
    rejected: false,
  }));
  assert.equal(validateFlow9WinnerState(state, ['approval-a', 'approval-b', 'approval-c']), true);
  state.approvals[2].approvalId = 'approval-a';
  assert.throws(() => validateFlow9WinnerState(state), /unik/);
});
