import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
export default defineConfig({
  testDir: './spse/tests/diagnostics',
  testMatch: 'tender-session-inspect.spec.js',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: './outputs/tender-inspect',
  use: { headless: true, ignoreHTTPSErrors: true },
});
