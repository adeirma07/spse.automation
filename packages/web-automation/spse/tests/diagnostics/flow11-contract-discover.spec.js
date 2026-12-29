import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow11Data } from '../../fixtures/data/flow11.data.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';

test('discover SPPBJ contract form', { tag: ['@QA-T1'] }, async ({ browser }) => {
  test.setTimeout(300000);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.env.SPSE_PACKAGE_MANIFEST), 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    const login = new LoginPage(page);
    const activePage = await login.login(
      process.env.SPSE_FLOW10_PPK_USERNAME
        || process.env.SPSE_PPK_USERNAME
        || process.env.SPSE_PPK_PP_USERNAME,
      process.env.SPSE_FLOW10_PPK_PASSWORD
        || process.env.SPSE_PPK_PASSWORD
        || process.env.SPSE_PPK_PP_PASSWORD,
      env.SPSE_PLATFORM.BASE_URL,
      {
        organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION
          || process.env.SPSE_PPK_ORGANIZATION
          || 'DINAS PERHUBUNGAN',
      }
    );
    await activatePackageStageSession({
      sessionPage: new TrainingSessionPage(activePage),
      sessionNumber: flow11Data.sessionNumber,
      packageId: manifest.procurementPackageId,
      stageName: flow11Data.stageName,
      timeOverride: flow11Data.contractTime,
    });
    const listUrl = new URL(`/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`, activePage.url()).href;
    await activePage.goto(listUrl, { waitUntil: 'domcontentloaded' });
    const contractLink = activePage.getByRole('link', { name: /^(?:Kontrak|SPK)$/, }).first();
    const contractHref = await contractLink.getAttribute('href');
    const sppbjLink = activePage.getByRole('link', { name: /SPPBJ\/PL\// }).first();
    const sppbjHref = await sppbjLink.getAttribute('href');
    await activePage.goto(new URL(sppbjHref, activePage.url()).href, { waitUntil: 'domcontentloaded' });
    fs.writeFileSync('/tmp/flow11-sppbj-saved.html', await activePage.content());
    const sppbjButtons = await activePage.locator('button:visible, input[type="submit"]:visible').evaluateAll((els) => els.map((el) => ({
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      id: el.id || null,
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      value: el.getAttribute('value'),
    })).filter(({
      text, id, name, value
    }) => text || id || name || value));
    const inviteLink = activePage.locator('#kirimEmail').first();
    const inviteHref = await inviteLink.getAttribute('href');
    await inviteLink.click();
    await activePage.waitForLoadState('domcontentloaded').catch(() => null);
    const inviteBodyText = ((await activePage.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim();
    const inviteButtons = await activePage.locator('button:visible, input[type="submit"]:visible').evaluateAll((els) => els.map((el) => ({
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      id: el.id || null,
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      value: el.getAttribute('value'),
    })).filter(({
      text, id, name, value
    }) => text || id || name || value));
    const inviteInputs = await activePage.locator('input:visible, select:visible, textarea:visible').evaluateAll((els) => els.map((el) => ({
      tag: el.tagName,
      id: el.id || null,
      name: el.getAttribute('name'),
      type: el.getAttribute('type'),
      value: 'value' in el ? el.value : null,
      placeholder: el.getAttribute('placeholder'),
    })));
    const inviteActualUrl = activePage.url();
    fs.writeFileSync('/tmp/flow11-contract-invite.html', await activePage.content());
    await activePage.screenshot({
      path: '/tmp/flow11-contract-invite.png',
      fullPage: true
    });
    const contractUrl = new URL(contractHref, activePage.url()).href;
    await activePage.goto(contractUrl, { waitUntil: 'domcontentloaded' });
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
    await activePage.screenshot({
      path: '/tmp/flow11-contract-form.png',
      fullPage: true
    });
    fs.writeFileSync('/tmp/flow11-contract-discover.json', JSON.stringify({
      listUrl,
      sppbjHref,
      sppbjButtons,
      inviteHref,
      inviteUrl: inviteActualUrl,
      inviteBodyText,
      inviteButtons,
      inviteInputs,
      href: contractHref,
      contractUrl: activePage.url(),
      bodyText,
      links,
      buttons,
      inputs
    }, null, 2));
    fs.writeFileSync('/tmp/flow11-contract.html', await activePage.content());
  } finally {
    await context.close();
  }
});
