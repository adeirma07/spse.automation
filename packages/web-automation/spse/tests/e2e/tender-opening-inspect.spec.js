/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { loginTenderActor } from '../../tender/session.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('inspect tender opening as pokja1', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }) => {
  const manifestPath = fs.existsSync('spse/runtime/tender/cirebon-dishub-tender-new.json')
    ? path.resolve('spse/runtime/tender/cirebon-dishub-tender-new.json')
    : path.resolve('packages/web-automation/spse/runtime/tender/cirebon-dishub-tender-new.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const tenderId = manifest.tenderId || '01M5V1CNXMMY1XSFD84HKE9P94';
  const baseUrl = manifest.baseUrl || 'https://pengadaan.eproc.dev/spse/';
  const trainingSessionId = manifest.preparationScheduleSession?.sessionId || 'QA_Reza';

  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: []
    },
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta',
  });
  const page = await context.newPage();

  // Monitor GraphQL & network calls
  page.on('response', async (response) => {
    const url = response.url();
    if (url.includes('/graphql') || url.includes('/api/') || url.includes('/spse/lelang')) {
      try {
        if (response.request().method() === 'POST' && url.includes('/graphql')) {
          const postData = response.request().postData();
          console.log('[GQL REQ]', postData?.slice(0, 300));
          const json = await response.json();
          console.log('[GQL RES]', JSON.stringify(json).slice(0, 300));
        }
      } catch {
        // Ignore non-JSON responses.
      }
    }
  });

  console.log('Logging in as pokja1...');
  const activePage = await loginTenderActor(page, 'pokja1');

  // Align training clock to opening window (05-11-2026 16:20)
  const targetTime = '05-11-2026 16:20';
  const tenderUrl = new URL(`/spse/lelang/${tenderId}`, baseUrl).href;
  const training = new TrainingSessionPage(activePage);
  console.log(`Setting training session ${trainingSessionId} clock to ${targetTime}...`);
  await training.activateNamedAndSetTime(trainingSessionId, targetTime, tenderUrl);

  // Navigate to tender detail page
  console.log(`Navigating to tender URL: ${tenderUrl}`);
  await activePage.goto(tenderUrl, { waitUntil: 'domcontentloaded' });
  await activePage.waitForTimeout(3000);

  const title = await activePage.title();
  const url = activePage.url();
  console.log(`Page title: "${title}", URL: "${url}"`);

  // Extract page text snippet
  const bodyText = (await activePage.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  console.log('Body snippet:', bodyText.slice(0, 1000));

  // Find all buttons and links
  const buttons = await activePage.locator('button').allInnerTexts();
  console.log('Buttons:', buttons.map(b => b.trim()).filter(Boolean));

  const links = await activePage.locator('a').allInnerTexts();
  console.log('Links:', links.map(l => l.trim()).filter(Boolean).slice(0, 30));

  // Navigate to /submissions URL
  const submissionsUrl = new URL(`/spse/lelang/${tenderId}/submissions`, baseUrl).href;
  console.log(`Checking submissions URL: ${submissionsUrl}`);
  const subRes = await activePage.goto(submissionsUrl, { waitUntil: 'domcontentloaded' });
  await activePage.waitForTimeout(5000);
  console.log(`Submissions URL status: ${subRes?.status()}, final URL: ${activePage.url()}`);
  const subBody = (await activePage.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  console.log('Submissions body snippet:', subBody.slice(0, 1500));
  const subButtons = await activePage.locator('button').allInnerTexts();
  console.log('Submissions Buttons:', subButtons.map(b => b.trim()).filter(Boolean));
  const subInputs = await activePage.locator('input').all();
  console.log('Submissions Inputs count:', subInputs.length);

  // Check possible routes like /spse/evaluasi/{tenderId}
  const evalUrl = new URL(`/spse/evaluasi/${tenderId}`, baseUrl).href;
  console.log(`Checking eval URL: ${evalUrl}`);
  const evalRes = await activePage.goto(evalUrl, { waitUntil: 'domcontentloaded' });
  await activePage.waitForTimeout(3000);
  console.log(`Eval URL status: ${evalRes?.status()}, final URL: ${activePage.url()}`);
  const evalBody = (await activePage.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  console.log('Eval body snippet:', evalBody.slice(0, 1000));

  const evalButtons = await activePage.locator('button').allInnerTexts();
  console.log('Eval Buttons:', evalButtons.map(b => b.trim()).filter(Boolean));

  await context.close();
});
