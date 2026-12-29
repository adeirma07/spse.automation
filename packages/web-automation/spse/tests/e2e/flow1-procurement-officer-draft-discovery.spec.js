import { test } from '../../fixtures/base.fixture.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  assertPpPrivateSession,
  assertPpStagingUrl,
  buildPpSetupTime,
  ensurePpStagingLanding,
} from '../../utils/pp-workflow.js';

test('Flow PP 1 memetakan draft QA Pengadaan Langsung milik PPK', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({
  spseBaseUrl,
  userPPKPP,
  nonTenderPPData,
  loginPage,
}, testInfo) => {
  test.setTimeout(300000);
  await loginPage.login(
    userPPKPP.username,
    userPPKPP.password,
    spseBaseUrl,
    {
      organization: nonTenderPPData.selection.loginOrganization,
      workUnit: nonTenderPPData.selection.loginWorkUnit,
    }
  );
  const page = loginPage.page;
  await ensurePpStagingLanding(page);
  const sessionNumber = assertPpPrivateSession(
    process.env.SPSE_TRAINING_SESSION || 34
  );
  await new TrainingSessionPage(page).activateAndSetTime(
    sessionNumber,
    process.env.SPSE_PP_SETUP_TIME || buildPpSetupTime(),
    {
      stageName: 'discovery draft Pengadaan Langsung PP',
      returnUrl: page.url(),
    }
  );
  await page.getByRole('link', {
    name: 'DAFTAR PAKET',
    exact: true,
  }).click();
  await page.getByRole('link', {
    name: 'Non Tender',
    exact: true,
  }).click();
  await page.waitForLoadState('domcontentloaded');
  assertPpStagingUrl(page.url());

  const search = page.getByRole('searchbox', { name: 'Cari:', });
  await search.fill('[QA] [Automation] [Pengadaan Langsung]');
  await search.press('Enter');
  const rows = page.locator('table tbody tr').filter({ hasText: '[QA] [Automation] [Pengadaan Langsung]', });
  await rows.first().waitFor({
    state: 'visible',
    timeout: 30000,
  });
  const evidence = await rows.evaluateAll(foundRows => foundRows.map(row => ({
    text: (row.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 900),
    links: [...row.querySelectorAll('a')].map(link => ({
      label: (link.textContent || '').replace(/\s+/g, ' ').trim(),
      pathname: new URL(link.href).pathname,
    })),
  })));
  await testInfo.attach('ppk-qa-direct-procurement-drafts', {
    body: JSON.stringify({
      sessionNumber,
      rows: evidence,
    }, null, 2),
    contentType: 'application/json',
  });
});
