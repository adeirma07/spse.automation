import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../../tender/session.js';
import { stageById } from '../../tender/workflow.js';
import {
  nextTenderStage, reconcileTenderOfferCheckpoint, saveReconciledTenderState
} from '../../tender/resume.js';
import { assertTenderScenarioContext } from '../../tender/scenario-context.js';
import { readTenderSubmissionStatus } from '../../tender/offer-signing.js';
import { TenderOfferPage } from '../../tender/offer.page.js';

test('Rekonsiliasi hasil penawaran Tender sebelum retry', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_TENDER_RECONCILE !== 'true', 'Gunakan test:tender --reconcile.');
  test.setTimeout(300000);
  const scenario = createTenderWorkflowData();
  const originalText = fs.readFileSync(scenario.manifestFile, 'utf8');
  const state = JSON.parse(originalText);
  assertTenderScenarioContext(state, scenario);
  const stage = stageById(process.env.SPSE_TENDER_STAGE);
  if (!/^(?:offer|offerFile2_)[123]$/.test(stage.id) || nextTenderStage(state).stage?.id !== stage.id) {
    throw new Error('Rekonsiliasi ini hanya untuk checkpoint penawaran pertama yang belum valid.');
  }
  const docType = /^offerFile2_/.test(stage.id)
    ? 'PRICE'
    : (stage.scheduleKey === 'offerFile1' ? 'TECHNICAL_ADMINISTRATION' : 'TECHNICAL_ADMINISTRATION_PRICE');
  const scopeHeading = docType === 'TECHNICAL_ADMINISTRATION'
    ? /Dokumen Penawaran Administrasi dan Teknis/i
    : docType === 'PRICE'
      ? /Dokumen Penawaran Harga/i
      : null;
  const context = await browser.newContext({
    storageState: {
      cookies: [],
      origins: []
    },
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), stage.actor);
    const detailUrl = new URL(`/spse/lelang/${state.tenderId}`, state.baseUrl).href;
    const response = await page.goto(detailUrl, { waitUntil: 'domcontentloaded' });
    expect(response?.ok()).toBe(true);
    await expect(page).toHaveURL(detailUrl);
    await expect(page.locator('body')).toContainText(state.packageName);
    const submission = await readTenderSubmissionStatus(page, state.tenderId, docType);
    const offer = new TenderOfferPage(page, state, scenario, stage.actor);
    const statusAfter = await offer.readOfferInfoText(scopeHeading);
    const final = submission.status === 'SUBMITTED'
      ? await offer.verifyFinalSubmission(detailUrl, {
        scopeHeading,
        docType
      })
      : {};
    if (!['NONE', 'WAITING_ESIGN', 'SUBMITTED'].includes(submission.status)) {
      throw new Error(`Status submission tidak dikenal: ${submission.status}; inFlight tetap dipertahankan.`);
    }
    const evidence = {
      actor: stage.actor,
      tenderId: state.tenderId,
      docType,
      offerPrice: docType === 'TECHNICAL_ADMINISTRATION' ? null : Number(scenario.offer.prices[stage.actor]),
      submission,
      statusAfter,
      ...final,
      reconciledFromServer: true,
      submittedThisRun: false,
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString(),
    };
    const reconciled = reconcileTenderOfferCheckpoint(state, stage.id, evidence);
    saveReconciledTenderState(scenario.manifestFile, reconciled, originalText);
    await testInfo.attach('tender-offer-reconciliation', {
      body: JSON.stringify(evidence),
      contentType: 'application/json'
    });
    process.stdout.write(`Rekonsiliasi ${stage.id}: ${submission.status}; tahap berikutnya ${reconciled.nextStage}.\n`);
  } finally {
    await context.close();
  }
});
