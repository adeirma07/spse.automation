import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { NewUiNonTenderPage } from '../pom/new-ui/non-tender.page.js';

function fixture(t) {
  const previous = process.env.SPSE_RUP_EXACT_PAGU;
  process.env.SPSE_RUP_EXACT_PAGU = '1005804403';
  t.after(() => {
    if (previous === undefined) delete process.env.SPSE_RUP_EXACT_PAGU;
    else process.env.SPSE_RUP_EXACT_PAGU = previous;
  });
  const row = {
    filter() { return this; },
    first() { return this; },
    async waitFor() {},
    async count() { return 1; },
    async innerText() { return '65922139 Alat CSSD Penunjukan langsung Rp. 1,0M'; },
  };
  const page = new EventEmitter();
  page.getByRole = () => row;
  const pom = new NewUiNonTenderPage(page);
  pom.getActivePage = () => page;
  page.emit('response', {
    url: () => 'https://pengadaan.eproc.dev/graphql',
    json: async () => ({
      data: {
        rups: [{
          __typename: 'RUP',
          rupCode: 65922139,
          name: 'Alat CSSD',
          totalBalance: 1005804403,
        }]
      }
    }),
  });
  return pom;
}

test('RUP berlabel Rp1,0M menerima HPS Rp1.000.000.001 jika pagu server mencukupi', async t => {
  const pom = fixture(t);
  const checkpoint = new Error('VERIFIED_BEFORE_CREATE');
  await assert.rejects(pom.selectRencanaAndCreatePaket({
    rupId: '65922139',
    rupName: 'Alat CSSD',
    metodeLabel: 'Penunjukan langsung',
    plannedHps: 1000000001,
    beforeCreate: () => { throw checkpoint; },
  }), error => error === checkpoint);
});

test('HPS satu rupiah di atas pagu server tetap ditolak sebelum membuat draft', async t => {
  const pom = fixture(t);
  let created = false;
  await assert.rejects(pom.selectRencanaAndCreatePaket({
    rupId: '65922139',
    metodeLabel: 'Penunjukan langsung',
    plannedHps: 1005804404,
    beforeCreate: () => { created = true; },
  }));
  assert.equal(created, false);
});

test('nilai server dari nama RUP berbeda tidak digunakan untuk melanjutkan draft', async t => {
  const pom = fixture(t);
  await assert.rejects(pom.selectRencanaAndCreatePaket({
    rupId: '65922139',
    rupName: 'RUP lain',
    metodeLabel: 'Penunjukan langsung',
    plannedHps: 1000000001,
  }), /Nama RUP pada respons server berbeda/);
});

test('spasi ganda pada nama RUP server tidak mengubah identitas RUP yang dipilih', async t => {
  const pom = fixture(t);
  const checkpoint = new Error('VERIFIED_BEFORE_CREATE');
  await assert.rejects(pom.selectRencanaAndCreatePaket({
    rupId: '65922139',
    rupName: '  Alat   CSSD  ',
    metodeLabel: 'Penunjukan langsung',
    plannedHps: 1000000001,
    beforeCreate: () => { throw checkpoint; },
  }), error => error === checkpoint);
});
