import fs from 'fs';
import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { FlowScheduleCoordinator } from '../../pom/training/flow-schedule.coordinator.js';
import { flow7Data } from '../../fixtures/data/flow7.data.js';
import { readPackageManifest } from '../../utils/package-manifest.js';

test('Pokja melihat kualifikasi penyedia dan surat penawaran', { tag: ['@QA-T1', '@feature:flow7', '@e2e'], }, async ({
  page,
  spseBaseUrl,
}, testInfo) => {
  test.setTimeout(600000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = readPackageManifest(manifestPath, { requiredFields: ['procurementPackageId', 'acceptedByProvider'], });

  const loginPage = new PokjaLoginPage(page);
  const activePage = await loginPage.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  const coordinator = new FlowScheduleCoordinator(
    new TrainingSessionPage(activePage)
  );
  await coordinator.activateStage({
    flowNumber: 7,
    stageKey: 'evaluation',
    sessionNumber: flow7Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    timeOverride: flow7Data.evaluationTime,
  });

  const packageUrl = new URL(
    `/spse/nontender/${manifest.procurementPackageId}`,
    activePage.url()
  ).href;
  await activePage.goto(packageUrl, { waitUntil: 'domcontentloaded' });
  const offerTab = activePage.getByRole('link', { name: /Penawaran Peserta/i, }).first();
  await expect(offerTab).toBeVisible();
  await offerTab.click();
  await activePage.waitForLoadState('domcontentloaded');
  const offerPageUrl = activePage.url();

  const evidenceDir = path.resolve(
    process.env.SPSE_OFFER_EVIDENCE_DIR || testInfo.outputDir
  );
  fs.mkdirSync(evidenceDir, { recursive: true });
  await activePage.screenshot({
    path: path.join(evidenceDir, '01-penawaran-peserta.png'),
    fullPage: true,
  });
  fs.writeFileSync(
    path.join(evidenceDir, '01-penawaran-peserta.html'),
    await activePage.content()
  );

  const bodyText = await activePage.locator('body').innerText();
  const links = await activePage.locator('a').evaluateAll((elements) => (
    elements.map((element) => ({
      text: (element.textContent || '').trim(),
      href: element.href,
    })).filter(({ text }) => text)
  ));
  fs.writeFileSync(
    path.join(evidenceDir, '01-page-inventory.json'),
    JSON.stringify({
      bodyText,
      links
    }, null, 2)
  );
  expect(bodyText).toContain(manifest.acceptedByProvider);

  const qualificationUrl = links.find(({ text }) => text === 'Kualifikasi')?.href;
  expect(qualificationUrl).toBeTruthy();
  await activePage.goto(qualificationUrl, { waitUntil: 'domcontentloaded' });
  await expect(activePage.locator('body')).toContainText(/ANGSAE BARU/i);
  await activePage.screenshot({
    path: path.join(evidenceDir, '02-kualifikasi-penyedia.png'),
    fullPage: true,
  });

  const offerLetterUrl = links.find(({ text }) => text === 'Cetak')?.href;
  expect(offerLetterUrl).toBeTruthy();
  await activePage.goto(offerPageUrl, { waitUntil: 'domcontentloaded' });
  const printOffer = activePage.getByRole('link', { name: /^Cetak$/ }).first();
  await expect(printOffer).toBeVisible();
  const downloadPromise = activePage.waitForEvent('download');
  await printOffer.click();
  const download = await downloadPromise;
  const downloadPath = path.join(
    evidenceDir,
    `03-surat-penawaran-${download.suggestedFilename()}`
  );
  await download.saveAs(downloadPath);
  expect(fs.statSync(downloadPath).size).toBeGreaterThan(0);
});
