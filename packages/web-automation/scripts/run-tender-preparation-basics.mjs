import fs from 'node:fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createTenderWorkflowData } from '../spse/fixtures/data/tender-workflow.data.js';
import { loginTenderActor, loginTenderAtHost } from '../spse/tender/session.js';
import { acquireTenderLock, nextTenderStage } from '../spse/tender/resume.js';
import { saveState } from '../spse/tender/workflow.js';
import { configureTenderBasics, configureTenderOfferChecklist } from '../spse/tender/preparation-basics.page.js';
dotenv.config({
  path: fileURLToPath(new URL('../../../.env', import.meta.url)),
  quiet: true
});
const scenario = createTenderWorkflowData();
const release = acquireTenderLock(scenario.manifestFile);
let browser;
try {
  const state = JSON.parse(fs.readFileSync(scenario.manifestFile, 'utf8'));
  const next = nextTenderStage(state);
  if (next.status !== 'READY' || next.stage.id !== 'preparation') throw new Error('Preparation tidak siap; periksa checkpoint dan rekonsiliasi.');
  browser = await chromium.launch({
    headless: !process.argv.includes('--headed'),
    slowMo: Number(process.env.SLOW_MO || 0)
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  context.setDefaultTimeout(30000);
  let page = await loginTenderActor(await context.newPage(), 'pokja1');
  page = await loginTenderAtHost(page, 'pokja1', new URL('/spse/login', state.baseUrl).href);
  const evidence = await configureTenderBasics(page, state, scenario, async () => {
    state.inFlight = 'preparation';
    state.preparationSubstep = 'businessQualificationAndValidity';
    saveState(scenario.manifestFile, state);
  });
  state.preparationBasics = evidence;
  state.preparationOfferChecklist = await configureTenderOfferChecklist(page, state, scenario, async () => {
    state.preparationSubstep = 'offerChecklist';
    saveState(scenario.manifestFile, state);
  });
  delete state.inFlight;
  delete state.lastFailure;
  delete state.retryAt;
  saveState(scenario.manifestFile, state);
  process.stdout.write(JSON.stringify({
    ...evidence,
    preparationComplete: false
  }));
} finally {
  await browser?.close();
  release();
}
