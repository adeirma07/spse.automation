import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './spse/tests/diagnostics',
  testMatch: 'tender-finalization-regression.spec.js',
  workers: 1,
  retries: 0,
  timeout: 20000,
  expect: { timeout: 1000 },
  reporter: 'list',
  outputDir: './outputs/tender-finalization-regression',
  use: {
    headless: true,
    ignoreHTTPSErrors: true
  },
});
