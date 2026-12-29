import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';
export default defineConfig({
  ...base,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  projects: [{
    name: 'provider-audit',
    testMatch: /(?:upload-runtime-readonly|provider-kbli-sbu-readonly|rup-consultancy-readonly|rup-armudi-readonly|provider-catalog-readonly|provider-2-4-readonly|provider-oap-list-readonly)\.spec\.js$/
  }],
});
