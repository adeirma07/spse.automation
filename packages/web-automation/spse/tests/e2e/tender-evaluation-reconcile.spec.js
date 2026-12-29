import fs from 'node:fs';
import { test } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../../tender/session.js';
import {
  nextTenderStage, reconcileTenderEvaluationCheckpoint, saveReconciledTenderState
} from '../../tender/resume.js';
import { assertTenderScenarioContext } from '../../tender/scenario-context.js';
import { EvaluationPage } from '../../pom/paket/evaluation.page.js';
import { submittedTenderParticipants } from '../../tender/evaluation.page.js';
import { readTenderServerPage } from '../../tender/finalization-server.page.js';

function sectionKeysForStage(stage) {
  if (stage.id === 'qualificationEvaluation') return ['qualification'];
  if (stage.id === 'file2Evaluation') return ['price'];
  if (stage.scheduleKey === 'file1Evaluation') return ['administration', 'technical'];
  return null;
}

test('Rekonsiliasi hasil evaluasi Tender dari server', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  const stageId = process.env.SPSE_TENDER_STAGE?.trim();
  test.skip(process.env.SPSE_TENDER_RECONCILE !== 'true'
    || !['evaluation', 'qualificationEvaluation', 'file2Evaluation'].includes(stageId),
  'Gunakan --reconcile pada tahap evaluasi Tender.');
  test.setTimeout(600000);
  const scenario = createTenderWorkflowData();
  const original = fs.readFileSync(scenario.manifestFile, 'utf8');
  const state = JSON.parse(original);
  assertTenderScenarioContext(state, scenario);
  const next = nextTenderStage(state);
  if (next.stage?.id !== stageId) throw new Error(`Checkpoint bukan tahap ${stageId}.`);

  const sectionKeys = sectionKeysForStage(next.stage);
  const evalUrl = new URL(`/spse/evaluasi/${state.tenderId}`, state.baseUrl).href;
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'pokja1');
    const observation = await readTenderServerPage(page, evalUrl, state);
    const rows = await page.locator('table tr').evaluateAll(trs => trs.map(r => {
      const link = r.querySelector('a[href*="/detail"]');
      return {
        text: r.innerText.replace(/\s+/g, ' ').trim(),
        participantName: link ? link.textContent?.trim() : null,
        detailHref: link ? link.getAttribute('href') : null,
      };
    })).then(items => items.filter(item => item.participantName));
    const { submitted } = submittedTenderParticipants(rows, scenario.providerAccounts);

    const evaluation = new EvaluationPage(page);
    evaluation.evaluationUrl = evalUrl;
    const results = [];
    let allPersisted = submitted.length > 0;
    for (const participant of submitted) {
      const detailUrl = new URL(participant.detailHref, evalUrl).href;
      try {
        const sections = await evaluation.validatePersistedEvaluation(detailUrl, { sectionKeys });
        const persisted = sections.length > 0 && sections.every(section => section.persisted === true);
        if (!persisted) allPersisted = false;
        results.push({
          providerQuery: participant.participantName,
          participantUrl: detailUrl,
          sections,
          persisted,
          completed: persisted,
        });
      } catch {
        allPersisted = false;
        break;
      }
    }

    const result = allPersisted
      ? {
        evidence: {
          tenderId: state.tenderId,
          packageName: state.packageName,
          sectionKeys,
          evaluationUrl: evalUrl,
          participants: submitted.map(item => ({
            name: item.participantName,
            detailHref: item.detailHref,
          })),
          results,
          verifiedAfterReload: true,
        },
      }
      : { observation, };

    const reconciled = reconcileTenderEvaluationCheckpoint(state, stageId, result);
    saveReconciledTenderState(scenario.manifestFile, reconciled, original);
    await testInfo.attach('tender-evaluation-reconciliation', {
      body: JSON.stringify(result),
      contentType: 'application/json'
    });
    process.stdout.write(`Evaluasi ${stageId} direkonsiliasi; tahap berikutnya ${reconciled.nextStage}.\n`);
  } finally {
    await context.close();
  }
});
