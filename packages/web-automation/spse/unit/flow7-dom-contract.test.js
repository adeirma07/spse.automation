import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertFlow7DomContract } from '../utils/flow7-dom-contract.js';

const fixtureDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../tests/fixtures'
);
const readFixture = (name) => fs.readFileSync(
  path.join(fixtureDirectory, name),
  'utf8'
);

function contractInput() {
  return {
    overviewHtml: readFixture('flow7-overview.contract.html'),
    detailHtml: readFixture('flow7-detail.contract.html'),
    invitationHtml: readFixture('flow7-invitation.contract.html'),
    provider: 'ANGSAE BARU',
  };
}

test('fixture DOM Flow 7 memenuhi kontrak locator dan mutation surface', () => {
  const result = assertFlow7DomContract(contractInput());
  assert.deepEqual(result, {
    providerMatchCount: 1,
    proofCheckboxCount: 7,
    invitationFieldCount: 6,
  });
});

test('kontrak DOM menolak provider duplikat atau form pembuktian hilang', () => {
  const input = contractInput();
  assert.throws(
    () => assertFlow7DomContract({
      ...input,
      overviewHtml: input.overviewHtml.replace(
        '</tbody>',
        '<tr><td><a>ANGSAE BARU</a></td></tr></tbody>'
      ),
    }),
    /provider exact ditemukan 2 kali/
  );
  assert.throws(
    () => assertFlow7DomContract({
      ...input,
      detailHtml: '<form action="other"></form>',
    }),
    /checklist_pembuktian/
  );
});
