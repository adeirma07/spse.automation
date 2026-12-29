import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import {
  DEFAULT_POSTAL_SERVER_URL,
  DEFAULT_POSTAL_STORAGE_STATE,
} from '../spse/utils/postal-email-validator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverUrl = (
  process.env.SPSE_POSTAL_SERVER_URL?.trim()
  || DEFAULT_POSTAL_SERVER_URL
).replace(/\/+$/, '');
const outputPath = path.resolve(
  __dirname,
  '..',
  process.env.SPSE_POSTAL_STORAGE_STATE?.trim() || DEFAULT_POSTAL_STORAGE_STATE
);

const AUTH_WAIT_TIMEOUT_MS = Number(process.env.SPSE_POSTAL_AUTH_TIMEOUT_MS || 240000);

async function isPostalPageReady(candidate, expectedOrigin) {
  if (!candidate || candidate.isClosed()) return false;
  try {
    const currentUrl = candidate.url();
    if (!currentUrl) return false;
    const parsedUrl = new URL(currentUrl);
    if (
      parsedUrl.origin !== expectedOrigin
      || parsedUrl.pathname.startsWith('/login')
      || !/^\/org\//.test(parsedUrl.pathname)
    ) {
      return false;
    }
    return await candidate.evaluate(() => {
      const text = document.body?.innerText || '';
      return /Outgoing Messages|My Settings|Logout/i.test(text);
    });
  } catch {
    return false;
  }
}

async function waitForAuthenticatedPostalPage(context, expectedOrigin, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const candidate of context.pages()) {
      if (await isPostalPageReady(candidate, expectedOrigin)) {
        return candidate;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error(
    `Timeout ${timeoutMs}ms menunggu halaman Postal (${expectedOrigin}) terbuka di tab mana pun.`
  );
}

async function main() {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const preferredChannel = process.env.SPSE_POSTAL_BROWSER_CHANNEL?.trim() || 'chrome';
  let browser;
  try {
    browser = await chromium.launch({
      headless: false,
      channel: preferredChannel,
    });
  } catch {
    browser = await chromium.launch({ headless: false });
  }
  const contextOptions = { ignoreHTTPSErrors: true };
  if (fs.existsSync(outputPath) && process.env.SPSE_POSTAL_FRESH_AUTH !== 'true') {
    try {
      JSON.parse(fs.readFileSync(outputPath, 'utf8'));
      contextOptions.storageState = outputPath;
    } catch {
      // Abaikan storageState rusak dan mulai sesi baru.
    }
  }
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();

  process.stdout.write(`Membuka Postal di ${serverUrl}/messages/outgoing\n`);
  process.stdout.write('Silakan selesaikan login Teleport di jendela browser yang terbuka...\n');
  await page.goto(`${serverUrl}/messages/outgoing`, { waitUntil: 'domcontentloaded' });

  const expectedOrigin = new URL(serverUrl).origin;
  const readyPage = await waitForAuthenticatedPostalPage(
    context,
    expectedOrigin,
    AUTH_WAIT_TIMEOUT_MS
  );
  process.stdout.write(`Halaman Postal terdeteksi di tab: ${readyPage.url()}\n`);

  await context.storageState({ path: outputPath });
  process.stdout.write(`Sesi Teleport Postal tersimpan di: ${outputPath}\n`);
  await browser.close();
}

main().catch((err) => {
  process.stderr.write(`Gagal menyimpan sesi Postal: ${err.message}\n`);
  process.exit(1);
});
