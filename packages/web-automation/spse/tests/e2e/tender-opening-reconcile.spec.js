import fs from 'node:fs';
import { test } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../../tender/session.js';
import {
  nextTenderStage, reconcileTenderOpeningCheckpoint, saveReconciledTenderState
} from '../../tender/resume.js';
import { assertTenderScenarioContext } from '../../tender/scenario-context.js';
import { TenderOpeningPage } from '../../tender/opening.page.js';

test('Rekonsiliasi hasil pemindaian dan pembukaan Tender', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_TENDER_RECONCILE !== 'true' || process.env.SPSE_TENDER_STAGE !== 'opening', 'Gunakan --reconcile pada tahap opening.');
  test.setTimeout(600000);
  const scenario = createTenderWorkflowData();
  const original = fs.readFileSync(scenario.manifestFile, 'utf8');
  const state = JSON.parse(original);
  assertTenderScenarioContext(state, scenario);
  if (nextTenderStage(state).stage?.id !== 'opening') throw new Error('Checkpoint bukan pembukaan Tender.');
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'pokja1');
    const evidence = await new TenderOpeningPage(page, state, scenario).verify();
    const reconciled = reconcileTenderOpeningCheckpoint(state, evidence);
    saveReconciledTenderState(scenario.manifestFile, reconciled, original);
    await testInfo.attach('tender-opening-reconciliation', {
      body: JSON.stringify(evidence),
      contentType: 'application/json'
    });
    process.stdout.write(`Pembukaan terverifikasi: ${evidence.participantCount} penyedia; tahap berikutnya ${reconciled.nextStage}.\n`);
  } finally {
    await context.close();
  }
});
