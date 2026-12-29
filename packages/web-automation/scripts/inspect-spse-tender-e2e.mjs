import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { env } from '../../common-module/config/index.js';
import { createTenderWorkflowData } from '../spse/fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../spse/tender/session.js';
import { readTenderSubmissionStatus } from '../spse/tender/offer-signing.js';

// GET-only inspection of the configured QA tender; no submission or clock changes.
const scenario = createTenderWorkflowData();
process.env.SPSE_UI_MODE = scenario.uiMode;
process.env.SPSE_POKJA_ORGANIZATION = scenario.organization;
process.env.SPSE_PPK_ORGANIZATION = scenario.organization;
process.env.SPSE_PPK_WORK_UNIT = scenario.workUnit;
process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
const state = JSON.parse(fs.readFileSync(scenario.manifestFile, 'utf8'));
const actor = process.argv[2] || 'pokja1';
const captureAssets = process.argv.includes('--assets');
const captureOfferStatus = process.argv.includes('--offer-status');
const targets = process.argv.slice(3).filter(arg => !['--assets', '--offer-status'].includes(arg));
if (!targets.length) targets.push(`/spse/lelang/${state.tenderId}`, `/spse/lelang/${state.tenderId}/edit`);
const browser = await chromium.launch({ headless: true });
const deadline = setTimeout(() => browser.close().catch(() => {}), 240000);
try {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: {
      width: 1470,
      height: 798
    },
    timezoneId: 'Asia/Jakarta'
  });
  context.on('page', tab => tab.on('framenavigated', frame => {
    if (frame === tab.mainFrame() && /^https?:/.test(frame.url())) {
      const url = new URL(frame.url());
      process.stdout.write(`Navigation: ${url.origin}${url.pathname}\n`);
    }
  }));
  process.stdout.write(`Inspecting ${actor} on ${scenario.baseUrl}\n`);
  let page = await loginTenderActor(await context.newPage(), actor);
  for (const target of targets) {
    const url = new URL(target, state.baseUrl);
    if (url.origin !== new URL(state.baseUrl).origin || !url.pathname.startsWith('/spse/')) throw new Error('Inspeksi harus pada host dan rute SPSE QA.');
    const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.trim().length > 50, undefined, { timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    const snapshot = await page.evaluate(() => ({
      url: location.origin + location.pathname + location.search,
      title: document.title,
      text: document.body.innerText,
      controls: Array.from(document.querySelectorAll('input,select,textarea,button')).filter(e =>
        !/password|token|secret|otp|pin/i.test([e.type, e.name, e.id].join(' '))).map(e => ({
        tag: e.tagName,
        id: e.id,
        name: e.name,
        type: e.type,
        value: e.value,
        text: e.innerText,
        disabled: e.disabled,
        checked: e.checked,
        visible: Boolean(e.getClientRects().length),
        options: e.tagName === 'SELECT' ? Array.from(e.options).map(o => ({
          value: o.value,
          text: o.text,
          selected: o.selected
        })) : undefined,
      })),
      links: Array.from(document.querySelectorAll('a')).map(e => ({
        text: e.innerText,
        href: e.getAttribute('href')
      })),
      forms: Array.from(document.forms).map(e => ({
        id: e.id,
        action: e.getAttribute('action'),
        method: e.method
      })),
      scripts: Array.from(document.scripts).filter(e => e.src).map(e => e.src),
    }));
    const dir = path.resolve('outputs/tender-e2e');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${actor}-${url.pathname.replace(/[^a-z0-9_-]/gi, '_')}.json`);
    fs.writeFileSync(file, JSON.stringify({
      status: response?.status(),
      at: new Date().toISOString(),
      ...snapshot
    }, null, 2), { mode: 0o600 });
    if (captureOfferStatus) {
      const submission = await readTenderSubmissionStatus(page, state.tenderId);
      fs.writeFileSync(file.replace(/\.json$/, '-offer-status.json'), JSON.stringify(submission, null, 2), { mode: 0o600 });
      process.stdout.write(`${JSON.stringify({ submission })}\n`);
    }
    if (captureAssets) {
      for (const scriptUrl of snapshot.scripts) {
        const assetUrl = new URL(scriptUrl);
        if (assetUrl.origin !== url.origin || !assetUrl.pathname.endsWith('.js')) continue;
        const asset = await context.request.get(assetUrl.href);
        if (!asset.ok()) continue;
        const assetDir = path.join(dir, 'assets');
        fs.mkdirSync(assetDir, { recursive: true });
        fs.writeFileSync(path.join(assetDir, path.basename(assetUrl.pathname)), await asset.text());
      }
    }
    process.stdout.write(`${JSON.stringify({
      file,
      status: response?.status(),
      url: snapshot.url,
      text: snapshot.text.slice(0, 1300)
    })}\n`);
  }
} finally {
  clearTimeout(deadline);
  await browser.close();
}
