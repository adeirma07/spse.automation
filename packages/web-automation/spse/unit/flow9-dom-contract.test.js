import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertFlow9DomContract } from '../utils/flow9-dom-contract.js';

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
    overviewHtml: readFixture('flow9-overview.contract.html'),
    winnerHtml: readFixture('flow9-winner.contract.html'),
    approvalHtml: readFixture('flow9-approval.contract.html'),
    provider: 'ANGSAE BARU',
  };
}

test('fixture DOM Flow 9 memenuhi kontrak mutasi dan tiga approval', () => {
  assert.deepEqual(assertFlow9DomContract(contractInput()), {
    providerMatchCount: 1,
    approvalMemberCount: 3,
    winnerMinutesUpload: true,
  });
});

test('kontrak DOM Flow 9 menolak provider, BAHP, atau roster yang ambigu', () => {
  const input = contractInput();
  assert.throws(() => assertFlow9DomContract({
    ...input,
    overviewHtml: input.overviewHtml.replace(
      '</tbody>',
      '<tr><td><a>ANGSAE BARU</a></td></tr></tbody>'
    ),
  }), /provider exact ditemukan 2 kali/);
  assert.throws(() => assertFlow9DomContract({
    ...input,
    winnerHtml: input.winnerHtml.replace('type="file"', 'type="text"'),
  }), /upload BAHP eksplisit hilang/);
  assert.throws(() => assertFlow9DomContract({
    ...input,
    approvalHtml: input.approvalHtml.replace('Pokja C', 'Pokja B'),
  }), /3 Pokja unik/);
});
