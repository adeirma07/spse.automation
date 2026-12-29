import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../../common-module/config/index.js';
import { chromium } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webAutomationRoot = path.resolve(__dirname, '..');

const actorKey = (process.env.SPSE_AUTH_ACTOR || 'PROVIDER').trim().toUpperCase();
const baseUrl = (
  process.env.SPSE_BASE_URL?.trim()
  || 'https://pengadaan-preproduction.eproc.dev/spse/'
);
const defaultRelativePath = `spse/.auth/preproduction-${actorKey.toLowerCase()}.json`;
const outputPath = path.resolve(
  webAutomationRoot,
  process.env.SPSE_AUTH_OUTPUT?.trim()
    || process.env[`SPSE_${actorKey}_STORAGE_STATE`]?.trim()?.replace(/^packages\/web-automation\//, '')
    || defaultRelativePath
);
const expectedName = (
  process.env.SPSE_AUTH_EXPECTED_NAME?.trim()
  || (actorKey === 'PROVIDER' ? process.env.SPSE_PROVIDER_DISPLAY_NAME?.trim() : '')
  || ''
);
const timeoutMs = Number(process.env.SPSE_ACTOR_AUTH_TIMEOUT_MS || 600000);

async function isActorPageReady(candidate, expectedOrigin, requiredName) {
  if (!candidate || candidate.isClosed()) return false;
  try {
    const parsedUrl = new URL(candidate.url());
    if (parsedUrl.origin !== expectedOrigin) return false;
    if (!parsedUrl.pathname.startsWith('/spse')) return false;
    if (/\/spse\/login\b/i.test(parsedUrl.pathname)) return false;
    return await candidate.evaluate((nameToMatch) => {
      const text = document.body?.innerText || '';
      const hasDashboardNav = /DAFTAR PAKET|PAKET BARU|Beranda/i.test(text)
        && /LOGOUT|Keluar|Admin - /i.test(text);
      if (!hasDashboardNav) return false;
      if (!nameToMatch) return true;
      return text.toLowerCase().includes(nameToMatch.toLowerCase());
    }, requiredName);
  } catch {
    return false;
  }
}

async function waitForAuthenticatedActorPage(context, expectedOrigin, requiredName, waitLimitMs) {
  const deadline = Date.now() + waitLimitMs;
  while (Date.now() < deadline) {
    for (const candidate of context.pages()) {
      if (await isActorPageReady(candidate, expectedOrigin, requiredName)) {
        return candidate;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(
    `Timeout ${waitLimitMs}ms menunggu sesi ${actorKey} terautentikasi di ${expectedOrigin}.`
  );
}

async function main() {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const preferredChannel = process.env.SPSE_BROWSER_CHANNEL?.trim() || 'chrome';
  let browser;
  try {
    browser = await chromium.launch({
      headless: false,
      channel: preferredChannel,
    });
  } catch {
    browser = await chromium.launch({ headless: false });
  }
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();

  const startUrl = new URL(actorKey === 'PROVIDER' ? '/spse/home' : '/spse/paket', baseUrl);
  process.stdout.write(`Membuka Chrome untuk login ${actorKey} di ${startUrl.href}\n`);
  process.stdout.write(`Menunggu login manual (+ reCAPTCHA bila muncul) hingga ${timeoutMs}ms...\n`);
  await page.goto(startUrl.href, { waitUntil: 'domcontentloaded' });
  await page.bringToFront().catch(() => null);
  if (process.platform === 'darwin') {
    try {
      execFileSync('osascript', ['-e', 'tell application "Google Chrome" to activate']);
    } catch {
      // Abaikan jika aktivasi window tidak tersedia.
    }
  }
  const masukButton = page.getByRole('button', {
    name: 'Masuk',
    exact: true,
  })
    .or(page.getByRole('link', { name: /^(Masuk|LOGIN)$/i }))
    .first();
  if (await masukButton.isVisible({ timeout: 5000 }).catch(() => false)) {
    await masukButton.click().catch(() => null);
  }

  const readyPage = await waitForAuthenticatedActorPage(
    context,
    startUrl.origin,
    expectedName,
    timeoutMs
  );
  await readyPage.waitForTimeout(1500);
  await context.storageState({ path: outputPath });
  process.stdout.write(`Sesi ${actorKey} tersimpan di: ${outputPath} (${readyPage.url()})\n`);
  await browser.close();
}

main().catch(error => {
  process.stderr.write(`${error?.stack || error?.message || String(error)}\n`);
  process.exit(1);
});
