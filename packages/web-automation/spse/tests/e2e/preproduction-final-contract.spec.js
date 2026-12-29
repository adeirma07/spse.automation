import { test, expect } from '../../fixtures/workflow.fixture.js';
import fs from 'node:fs';
import path from 'node:path';
import { createActorEvidenceContext, closeActorEvidenceContext } from '../../utils/actor-video-evidence.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

test('Preproduction: status akhir Selesai setelah konfirmasi Penyedia056', { tag: ['@QA-T1', '@e2e'] }, async ({
  browser, page, spseBaseUrl, userPPK, packageManifest,
}, testInfo) => {
  test.skip(process.env.SPSE_PREPROD_COMPLETION !== 'true', 'Opt-in verifikasi akhir preproduction.');
  const observationTimeout = Number(process.env.SPSE_FINAL_STATUS_TIMEOUT_MS || 120000);
  if (!Number.isInteger(observationTimeout) || observationTimeout < 30000 || observationTimeout > 3600000) {
    throw new Error('Batas observasi status harus 30000–3600000ms; nilai ini bukan SLA bisnis.');
  }
  test.setTimeout(observationTimeout + 180000);
  const { manifest, manifestPath } = packageManifest;
  expect(new URL(spseBaseUrl).hostname).toBe('pengadaan-preproduction.eproc.dev');
  expect(manifest.preproductionSellerApprovalAttempt?.clickedAt).toBeTruthy();
  expect(Number(manifest.preproductionPhysicalProgress.persisted)).toBe(100);
  const activePage = await new LoginPage(page).login(
    process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
    process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
    spseBaseUrl,
    { organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION }
  );
  const listUrl = new URL(`/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`, spseBaseUrl).href;
  const row = activePage.locator('table tbody tr').filter({ has: activePage.locator(`a[href*="${manifest.flow10SppbjId}"]`), });
  const observations = [];
  let previousStatus;
  await expect.poll(async () => {
    await activePage.goto(listUrl, { waitUntil: 'domcontentloaded' });
    await row.waitFor({
      state: 'visible',
      timeout: 15000
    });
    const currentStatus = (await row.locator('td').nth(8).innerText()).trim();
    const observation = {
      status: currentStatus,
      observedAt: new Date().toISOString()
    };
    observations.push(observation);
    fs.appendFileSync(path.join(path.dirname(manifestPath), 'status-observations.jsonl'), JSON.stringify(observation) + '\n');
    if (currentStatus !== previousStatus) {
      await captureGuideStep(activePage, {
        instruction: `Status kontrak ${currentStatus} teramati pada pemeriksaan PPK`,
        action: 'Validasi',
        target: row,
        expected: 'Catat status dan waktunya; kelulusan akhir memerlukan Selesai.',
      });
      previousStatus = currentStatus;
    }
    return currentStatus;
  }, {
    timeout: observationTimeout,
    intervals: [2000, 5000, 10000]
  }).toBe('Selesai');
  await expect(row).toHaveCount(1);
  expect(await row.locator('td').nth(2).innerText()).toContain('SENTOSA KARUNIA JAYA');
  await captureGuideStep(activePage, {
    instruction: 'Status akhir kontrak Selesai terverifikasi melalui login baru PPK',
    action: 'Validasi',
    target: row,
    expected: 'Paket QA baru berstatus Selesai setelah konfirmasi penyedia.',
  });
  const verifiedAt = new Date().toISOString();
  const completion = {
    status: 'Selesai',
    packageId: manifest.procurementPackageId,
    sppbjId: manifest.flow10SppbjId,
    contractId: manifest.flow14PaymentEvidence.contractId,
    url: activePage.url(),
    row: await row.innerText(),
    verifiedAt,
    verificationSource: 'fresh-PPK-session-after-provider-confirmation',
    observationTimeoutMs: observationTimeout,
    observations,
  };
  const recheckContext = await createActorEvidenceContext(browser, testInfo, 'ppk-final-persistence', {
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta',
  });
  let persistence;
  try {
    const recheck = await new LoginPage(await recheckContext.newPage()).login(
      process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
      process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
      spseBaseUrl,
      { organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION }
    );
    await recheck.goto(listUrl, { waitUntil: 'domcontentloaded' });
    await recheck.reload({ waitUntil: 'domcontentloaded' });
    const recheckRow = recheck.locator('table tbody tr').filter({ has: recheck.locator(`a[href*="${manifest.flow10SppbjId}"]`), });
    await expect(recheckRow.locator('td').nth(8)).toHaveText('Selesai');
    await captureGuideStep(recheck, {
      instruction: 'Status Selesai tetap tersimpan pada konteks login PPK berikutnya',
      action: 'Validasi',
      target: recheckRow,
      expected: 'Status Selesai bukan hanya tampilan lama dari sesi sebelumnya.',
    });
    persistence = {
      status: 'Selesai',
      verifiedAt: new Date().toISOString(),
      row: await recheckRow.innerText()
    };
  } finally {
    await closeActorEvidenceContext(recheckContext, testInfo);
  }
  updatePackageManifest(manifestPath, {
    contractStatus: 'Selesai',
    e2eStatus: 'COMPLETED',
    preproductionCompletion: completion,
    preproductionCompletionPersistence: persistence,
    preproductionSellerApproval: {
      ...manifest.preproductionSellerApprovalAttempt,
      verifiedAt,
      confirmationSource: completion.verificationSource,
    },
  });
});
