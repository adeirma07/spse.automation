import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProviderLoginPage } from '../pom/auth/provider-login.page.js';
import { PokjaLoginPage } from '../pom/auth/pokja-login.page.js';

test('Provider login forwards retry attempt and keeps explicit company', async t => {
  const page = {};
  let received;
  t.mock.method(PokjaLoginPage.prototype, 'login', async (...args) => {
    received = args;
    return page;
  });
  t.mock.method(ProviderLoginPage.prototype, 'isAuthenticated', async () => true);
  const login = new ProviderLoginPage(page);
  await login.login({
    username: 'qa@example.test',
    password: 'unit-test-only',
    displayName: 'BANJIR MAS JAYA'
  }, 'https://example.test/spse/', 3);
  assert.equal(received[2], 3);
  assert.equal(login.providerDisplayName, 'BANJIR MAS JAYA');
});

test('Fresh legacy provider login uses provider home instead of the restricted officer list', async t => {
  const previousEnv = process.env.ENV;
  const previousUi = process.env.SPSE_UI_MODE;
  process.env.ENV = 'UNIT';
  process.env.SPSE_UI_MODE = 'legacy';
  t.after(() => {
    if (previousEnv === undefined) delete process.env.ENV;
    else process.env.ENV = previousEnv;
    if (previousUi === undefined) delete process.env.SPSE_UI_MODE;
    else process.env.SPSE_UI_MODE = previousUi;
  });
  let url = 'https://qa.example.test/spse';
  const navigations = [];
  const loginControl = {
    first() { return this; },
    async innerText() { return ''; },
    async waitFor() {},
    async isVisible() { return true; },
    async click() {},
  };
  const page = {
    url: () => url,
    locator: () => loginControl,
    getByRole: () => ({ async isVisible() { return false; } }),
    async goto(destination) {
      url = destination;
      navigations.push(destination);
    },
    async waitForTimeout() {},
  };
  t.mock.method(PokjaLoginPage.prototype, 'gotoWithRetry', async destination => {
    url = destination;
  });
  t.mock.method(ProviderLoginPage.prototype, 'completeCredentials', async () => {});
  t.mock.method(PokjaLoginPage.prototype, 'bypassSecurityKey', async () => {});
  t.mock.method(PokjaLoginPage.prototype, 'selectSpseAccessIfNeeded', async () => page);
  t.mock.method(ProviderLoginPage.prototype, 'selectPokjaRole', async () => {
    url = 'https://qa.example.test/spse/after-role';
  });
  t.mock.method(ProviderLoginPage.prototype, 'isAuthenticated', async () => url === 'https://qa.example.test/spse/home');
  await new ProviderLoginPage(page).login({
    username: 'qa@example.test',
    password: 'unit-test-only',
    displayName: 'Perusahaan QA',
  }, 'https://qa.example.test/spse');
  assert.deepEqual(navigations, ['https://qa.example.test/spse/home']);
});
