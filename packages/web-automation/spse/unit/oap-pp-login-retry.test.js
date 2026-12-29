import assert from 'node:assert/strict';
import test from 'node:test';
import { LoginPage } from '../pom/auth/login.page.js';
import { OapPpLoginPage } from '../pom/auth/oap-pp-login.page.js';

const locator = {
  or() { return this; },
  first() { return this; }
};
const page = {
  locator: () => locator,
  getByRole: () => locator
};

test('retry PP mempertahankan pemeriksa role dan satker PP, bukan pemeriksa PPK', () => {
  const login = new OapPpLoginPage(page);
  login.actor = {
    displayName: 'PP DKI',
    workUnit: 'SUKU DINAS DKI'
  };
  const retry = login.createRetryLoginPage(page);
  assert.ok(retry instanceof OapPpLoginPage);
  assert.equal(retry.actor, login.actor);
  assert.equal(retry.isAuthenticated, OapPpLoginPage.prototype.isAuthenticated);
  const ppkRetry = new LoginPage(page).createRetryLoginPage(page);
  assert.ok(!(ppkRetry instanceof OapPpLoginPage));
});

test('login PP menunggu header yang terlambat dan menerima variasi kapitalisasi nama', async () => {
  const login = Object.create(OapPpLoginPage.prototype);
  login.actor = {
    displayName: 'SPSE TEST PP - Pokja Pemilihan',
    workUnit: 'SUKU DINAS DKI'
  };
  let reads = 0;
  const fake = {
    getByRole: () => ({ first: () => ({ waitFor: async () => {} }) }),
    locator: selector => ({ allInnerTexts: async () => selector.startsWith('header') ? (++reads < 2 ? [] : ['Spse Test Pp Pokja Pemilihan PP - SUKU DINAS DKI']) : [] }),
    waitForTimeout: async () => {},
  };
  assert.equal(await login.isAuthenticated(fake, 100), true);
  assert.ok(reads >= 2);
});

test('nama akun PP tidak membolehkan role PPK pada satker yang sama', async () => {
  const login = Object.create(OapPpLoginPage.prototype);
  login.actor = {
    displayName: 'SPSE TEST PP',
    workUnit: 'SUKU DINAS DKI'
  };
  const fake = {
    getByRole: () => ({ first: () => ({ waitFor: async () => {} }) }),
    locator: () => ({ allInnerTexts: async () => ['SPSE TEST PP PPK - SUKU DINAS DKI'] }),
    waitForTimeout: async () => {},
  };
  assert.equal(await login.isAuthenticated(fake, 1), false);
});
