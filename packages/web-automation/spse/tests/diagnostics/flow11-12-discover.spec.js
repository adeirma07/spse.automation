import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('discover e-Kontrak routes after SPPBJ', async ({ browser }) => {
  test.setTimeout(300000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    const login = new LoginPage(page);
    const activePage = await login.login(
      process.env.SPSE_PPK_PP_USERNAME || process.env.SPSE_PPK_USERNAME,
      process.env.SPSE_PPK_PP_PASSWORD || process.env.SPSE_PPK_PASSWORD,
      env.SPSE_PLATFORM.BASE_URL,
      {
        organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION
          || 'DINAS PERHUBUNGAN',
      }
    );
    const session = new TrainingSessionPage(activePage);
    await session.activateAndSetTime(25, '31-08-2026 10:00');
    const base = activePage.url();
    const candidates = [
      '/spse/beranda/nontender',
      '/spse/sppbj-pl/listsppbjpl?plId=' + manifest.procurementPackageId,
      '/spse/e-kontrak',
      '/spse/ekontrak',
      '/spse/kontrak',
      '/spse/kontrak/list',
      '/spse/econtract',
      '/spse/econtract/list',
      '/spse/e-kontrak/list',
      '/spse/sppbj-pl/sppbjppkpl?plId=' + manifest.procurementPackageId,
      '/spse/nontender/' + manifest.procurementPackageId,
    ];
    const routes = [];
    for (const route of candidates) {
      const url = new URL(route, base).href;
      await activePage.goto(url, { waitUntil: 'domcontentloaded' });
      const bodyText = ((await activePage.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim();
      const links = await activePage.locator('a:visible').evaluateAll((els) => els.map((el) => ({
        text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
        href: el.getAttribute('href'),
      })).filter(({ text, href }) => text || href));
      const buttons = await activePage.locator('button:visible').evaluateAll((els) => els.map((el) => ({
        text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
        id: el.id || null,
        name: el.getAttribute('name'),
      })).filter(({ text, id, name }) => text || id || name));
      const inputs = await activePage.locator('input:visible, select:visible, textarea:visible').evaluateAll((els) => els.map((el) => ({
        tag: el.tagName,
        id: el.id || null,
        name: el.getAttribute('name'),
        type: el.getAttribute('type'),
        value: 'value' in el ? el.value : null,
      })));
      routes.push({ requested: url, actual: activePage.url(), bodyText, links, buttons, inputs });
    }
    fs.writeFileSync('/tmp/flow11-12-discover.json', JSON.stringify({ manifest, routes }, null, 2));
  } finally {
    await context.close();
  }
});
