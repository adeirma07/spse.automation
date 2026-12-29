import fs from 'node:fs';
import { test } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../../tender/session.js';
import {
  nextTenderStage, reconcileTenderFinalizationCheckpoint, saveReconciledTenderState
} from '../../tender/resume.js';
import { assertTenderScenarioContext } from '../../tender/scenario-context.js';
import { readTenderServerPage, tenderListUrl } from '../../tender/finalization-server.page.js';
import { TenderWinnerPage } from '../../tender/winner.page.js';
import { TenderSppbjPage } from '../../tender/sppbj.page.js';
import { TenderContractPage } from '../../tender/contract.page.js';
import { sppbjRecord } from '../../tender/finalization-evidence.js';
import { isFinalContractStatus } from '../../utils/contract-signing.js';

test('Rekonsiliasi pemenang, SPPBJ, atau kontrak Tender dari server tanpa transaksi', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_TENDER_RECONCILE !== 'true', 'Gunakan test:tender --reconcile.');
  test.setTimeout(300000);
  const scenario = createTenderWorkflowData();
  const original = fs.readFileSync(scenario.manifestFile, 'utf8');
  const state = JSON.parse(original);
  assertTenderScenarioContext(state, scenario);
  const stage = nextTenderStage(state).stage?.id;
  if (!['winner', 'sppbj', 'contract'].includes(stage) || process.env.SPSE_TENDER_STAGE !== stage) {
    throw new Error('Tahap rekonsiliasi akhir tidak cocok dengan checkpoint pertama yang belum valid.');
  }
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'ppk');
    let result;
    if (stage === 'winner') {
      const url = new URL(`/spse/lelang/${state.tenderId}`, state.baseUrl).href;
      const observation = await readTenderServerPage(page, url, state);
      if (/Belum Ada Pemenang|Pemenang belum ditetapkan/i.test(observation.text)) {
        result = { observation };
      } else {
        const pokjaContext = await browser.newContext({
          ignoreHTTPSErrors: true,
          timezoneId: 'Asia/Jakarta'
        });
        try {
          const pokja = await loginTenderActor(await pokjaContext.newPage(), 'pokja1');
          result = { evidence: await new TenderWinnerPage(pokja, state, scenario).verify() };
        } finally {
          await pokjaContext.close();
        }
      }
    } else {
      const observation = await readTenderServerPage(page, tenderListUrl(state), state, 'Nomor SPPBJ');
      const previous = state.evidence.sppbj;
      const record = sppbjRecord(observation, {
        number: previous?.sppbjNumber
        || scenario.sppbj?.number || `027/SPPBJ-QA/${state.tenderId}`,
        id: previous?.sppbjId,
        provider: state.evidence.winner.winnerName
      });
      if (stage === 'sppbj') result = record
        ? { evidence: await new TenderSppbjPage(page, state, scenario).verify() } : { observation };
      else result = record && !isFinalContractStatus(record.status)
        ? { observation } : { evidence: await new TenderContractPage(page, state, scenario).verify() };
    }
    const reconciled = reconcileTenderFinalizationCheckpoint(state, stage, result);
    saveReconciledTenderState(scenario.manifestFile, reconciled, original);
    await testInfo.attach('tender-finalization-reconciliation', {
      body: JSON.stringify(result),
      contentType: 'application/json'
    });
    process.stdout.write(`Rekonsiliasi ${stage}: ${result.evidence ? 'terverifikasi' : 'belum selesai'}; tahap berikutnya ${reconciled.nextStage}.\n`);
  } finally {
    await context.close();
  }
});
