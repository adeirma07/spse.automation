import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('discover provider contract signing surface', { tag: ['@QA-T1'] }, async ({ browser }) => {
  test.setTimeout(300000);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.env.SPSE_PACKAGE_MANIFEST), 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    const login = new ProviderLoginPage(page);
    const activePage = await login.login({
      username: process.env.SPSE_FLOW12_PROVIDER_USERNAME
        || process.env.SPSE_PROVIDER_USERNAME,
      password: process.env.SPSE_FLOW12_PROVIDER_PASSWORD
        || process.env.SPSE_PROVIDER_PASSWORD,
    }, env.SPSE_PLATFORM.BASE_URL);
    await new TrainingSessionPage(activePage).activateAndSetTime(25, '31-08-2026 10:00');
    const packagePage = new ProviderPackagePage(activePage);
    await packagePage.openAcceptedNonTenderPackageFromHome(manifest);
    const bodyText = ((await activePage.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim();
    const links = await activePage.locator('a:visible').evaluateAll((els) => els.map((el) => ({
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      href: el.getAttribute('href'),
    })).filter(({ text, href }) => text || href));
    const buttons = await activePage.locator('button:visible, input[type="submit"]:visible').evaluateAll((els) => els.map((el) => ({
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      id: el.id || null,
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      value: el.getAttribute('value'),
    })).filter(({
      text, id, name, value
    }) => text || id || name || value));
    const inputs = await activePage.locator('input:visible, select:visible, textarea:visible').evaluateAll((els) => els.map((el) => ({
      tag: el.tagName,
      id: el.id || null,
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      value: 'value' in el ? el.value : null,
      accept: el.getAttribute('accept'),
    })));
    const directRoutes = [
      `/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`,
      `/spse/surat-perjanjian-pl/suratperjanjianppkpl?sppbjId=${manifest.flow10SppbjId}`,
      `/spse/sppbj-pl/sppbjppkpl?plId=${manifest.procurementPackageId}&sppbjId=${manifest.flow10SppbjId}`,
    ];
    const directResults = [];
    for (const route of directRoutes) {
      await activePage.goto(new URL(route, activePage.url()).href, { waitUntil: 'domcontentloaded' });
      directResults.push({
        requested: route,
        actual: activePage.url(),
        bodyText: ((await activePage.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim(),
        buttons: await activePage.locator('button:visible, input[type="submit"]:visible').evaluateAll((els) => els.map((el) => ({
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
          id: el.id || null,
          name: el.getAttribute('name'),
          value: el.getAttribute('value'),
        })).filter(({
          text, id, name, value
        }) => text || id || name || value)),
      });
    }
    const candidateRoutes = [
      '/spse/home',
      '/spse/lelang_baru',
      '/spse/beranda/nontender',
      '/spse/paket',
      '/spse/e-kontrak',
      '/spse/ekontrak',
      '/spse/kontrak',
      '/spse/sppbj',
    ];
    const candidateResults = [];
    for (const route of candidateRoutes) {
      await activePage.goto(new URL(route, activePage.url()).href, { waitUntil: 'domcontentloaded' });
      candidateResults.push({
        requested: route,
        actual: activePage.url(),
        bodyText: ((await activePage.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim(),
        links: await activePage.locator('a:visible').evaluateAll((els) => els.map((el) => ({
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
          href: el.getAttribute('href'),
        })).filter(({ text, href }) => text || href)),
      });
    }
    await activePage.screenshot({
      path: '/tmp/flow12-provider-package.png',
      fullPage: true
    });
    fs.writeFileSync('/tmp/flow12-provider-discover.json', JSON.stringify({
      url: activePage.url(),
      bodyText,
      links,
      buttons,
      inputs,
      directResults,
      candidateResults
    }, null, 2));
    fs.writeFileSync('/tmp/flow12-provider.html', await activePage.content());
  } finally {
    await context.close();
  }
});
