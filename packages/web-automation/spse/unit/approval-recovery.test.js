import assert from 'node:assert/strict';
import test from 'node:test';
import { PokjaApprovalPage } from '../pom/paket/pokja-approval.page.js';
import { UkpbjApprovalPage } from '../pom/paket/ukpbj-approval.page.js';

function approvalHarness({ visible = true, hiddenFails = false } = {}) {
  const events = [];
  const page = {
    locator: () => ({
      isVisible: async () => visible,
      waitFor: async () => {
        events.push('form-hidden');
        if (hiddenFails) throw new Error('approval unresolved');
      },
    }),
    getByRole: () => ({
      waitFor: async () => {},
      click: async () => { events.push('submit'); },
    }),
    waitForLoadState: async () => {},
  };
  const pom = new PokjaApprovalPage(page);
  pom.manifest = {
    packageId: 'preparation',
    packageName: 'QA package'
  };
  pom.activePackageId = 'procurement';
  pom.openAssignedPackage = async manifest => {
    assert.equal(manifest.procurementPackageId, 'procurement');
    events.push('reopen-exact');
  };
  let approvalReads = 0;
  pom.readApprovalRows = async () => {
    approvalReads++;
    return approvalReads === 1
      ? [{
        approvalId: 'prior-member',
        approved: true
      }]
      : [{
        approvalId: 'prior-member',
        approved: true
      }, {
        approvalId: 'current-member',
        approved: true
      }];
  };
  pom.verifyCurrentMemberAlreadyApproved = async () => {
    events.push('verify-server');
    return {
      memberName: 'Member',
      approvalId: pom.currentApprovalId,
      verifiedFromServerPage: true
    };
  };
  return {
    pom,
    events
  };
}

test('approval redirect: reopen exact procurement before verifying server row', async () => {
  const { pom, events } = approvalHarness();
  const evidence = await pom.approveIntegrityPact();
  assert.deepEqual(events, ['submit', 'form-hidden', 'reopen-exact', 'verify-server']);
  assert.equal(evidence.submittedThisRun, true);
  assert.equal(evidence.approvalId, 'current-member');
});

test('recovery without form verifies server without replaying approval', async () => {
  const { pom, events } = approvalHarness({ visible: false });
  const evidence = await pom.approveIntegrityPact();
  assert.deepEqual(events, ['verify-server']);
  assert.equal(evidence.submittedThisRun, undefined);
});

test('unresolved approval fails without retrying mutation', async () => {
  const { pom, events } = approvalHarness({ hiddenFails: true });
  await assert.rejects(pom.approveIntegrityPact(), /unresolved/);
  assert.deepEqual(events, ['submit', 'form-hidden']);
});

test('approval requires previously resolved package identity', async () => {
  const { pom, events } = approvalHarness();
  pom.activePackageId = null;
  await assert.rejects(pom.approveIntegrityPact(), /validasi paket/);
  assert.deepEqual(events, []);
});

test('schedule parser rejects calendar rollover and invalid clock values', () => {
  const pom = new PokjaApprovalPage({});
  for (const value of ['31-02-2026 08:00', '01-13-2026 08:00',
    '01-01-2026 24:00', '01-01-2026 08:60', '29-02-2025 08:00', '']) {
    assert.equal(Number.isNaN(pom.parseDateTime(value).getTime()), true, value);
  }
  assert.equal(pom.parseDateTime('29-02-2024 08:30').getMinutes(), 30);
});

test('UKPBJ recognizes assignment chooser without requiring file input', async () => {
  const visible = {
    or() { return this; },
    first() { return this; },
    isVisible: async () => true,
  };
  const pom = new UkpbjApprovalPage({
    getByRole: () => visible,
    locator: () => visible,
  });
  pom.getActivePage = () => pom.page;
  await pom.reviewAndMarkComplete();
});

test('ambiguous changes never produce successful approval evidence', async () => {
  const { pom, events } = approvalHarness();
  let reads = 0;
  pom.readApprovalRows = async () => reads++ === 0 ? [] : [
    {
      approvalId: 'member-a',
      approved: true
    }, {
      approvalId: 'member-b',
      approved: true
    },
  ];
  await assert.rejects(pom.approveIntegrityPact(), /tepat satu/);
  assert.deepEqual(events, ['submit', 'form-hidden', 'reopen-exact']);
});
