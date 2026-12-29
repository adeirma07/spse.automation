/* eslint-disable test-tagging/require-valid-tag -- Opt-in recovery of a partially committed Tender stage. */
import fs from 'node:fs';
import { test } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../../tender/session.js';
import { TenderWinnerPage } from '../../tender/winner.page.js';
import { assertTenderScenarioContext } from '../../tender/scenario-context.js';
import {
  nextTenderStage, reconcileTenderFinalizationCheckpoint, saveReconciledTenderState
} from '../../tender/resume.js';

test('Complete BAHP and announcement after verified winner approvals', async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_TENDER_COMPLETE_WINNER !== 'true');
  test.setTimeout(600000);
  const scenario = createTenderWorkflowData();
  const original = fs.readFileSync(scenario.manifestFile, 'utf8');
  const state = JSON.parse(original);
  assertTenderScenarioContext(state, scenario);
  if (nextTenderStage(state).stage?.id !== 'winner' || state.inFlight !== 'winner') throw new Error('Tidak ada penetapan winner parsial untuk dilanjutkan.');
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'pokja1');
    const evidence = await new TenderWinnerPage(page, state, scenario).completeAnnouncement(() => {
      if (fs.readFileSync(scenario.manifestFile, 'utf8') !== original) throw new Error('Manifest berubah sebelum kelanjutan transaksi.');
    });
    const reconciled = reconcileTenderFinalizationCheckpoint(state, 'winner', { evidence });
    saveReconciledTenderState(scenario.manifestFile, reconciled, original);
    await testInfo.attach('winner-completed-from-server', {
      body: JSON.stringify(evidence),
      contentType: 'application/json'
    });
    process.stdout.write(`Pemenang, BAHP, dan pengumuman terverifikasi; berikutnya ${reconciled.nextStage}.\n`);
  } finally { await context.close(); }
});
