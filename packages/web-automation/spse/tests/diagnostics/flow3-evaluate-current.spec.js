import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('diagnostic evaluate current package before negotiation', async ({ browser }) => {
  test.setTimeout(300000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    const login = new PokjaLoginPage(page);
    const activePage = await login.login({
      username: process.env.SPSE_POKJA_1_USERNAME,
      password: process.env.SPSE_POKJA_1_PASSWORD,
    }, env.SPSE_PLATFORM.BASE_URL);
    const sessionPage = new TrainingSessionPage(activePage);
    await sessionPage.activateAndSetTime(25, '25-08-2026 10:00');
    const evaluationUrl = new URL(
      `/spse/evaluasinontender/${manifest.procurementPackageId}`,
      activePage.url()
    ).href;
    await activePage.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    const participant = activePage.getByRole('link', { name: /ANGSAE BARU/i }).first();
    await participant.click();
    await activePage.waitForLoadState('domcontentloaded');

    const kswp = activePage.locator('#btnCekKSWP');
    if (await kswp.isVisible().catch(() => false)) {
      await kswp.click();
      await activePage.waitForTimeout(1500);
    }
    const qualificationForm = activePage.locator('form[action*="checklist_kualifikasi"]');
    const qualificationChecks = qualificationForm.locator('input[type="checkbox"]');
    const qualificationCount = await qualificationChecks.count();
    for (let index = 0; index < qualificationCount; index += 1) {
      const checkbox = qualificationChecks.nth(index);
      if (await checkbox.isEnabled().catch(() => false)) {
        await checkbox.check();
      }
    }
    await qualificationForm.locator('button#simpan').click();
    await activePage.waitForLoadState('domcontentloaded').catch(() => null);

    await activePage.locator('a[href="#administrasi"]').click();
    const adminForm = activePage.locator('form[action*="checklist_admin"]');
    const adminChecks = adminForm.locator('input[type="checkbox"]');
    const adminCount = await adminChecks.count();
    for (let index = 0; index < adminCount; index += 1) {
      const checkbox = adminChecks.nth(index);
      if (await checkbox.isEnabled().catch(() => false)) {
        await checkbox.check();
      }
    }
    await adminForm.locator('button#simpan').click();
    await activePage.waitForLoadState('domcontentloaded').catch(() => null);

    await activePage.locator('a[href="#teknis"]').click();
    const technicalForm = activePage.locator('form[action*="checklist_teknis"]');
    if (await technicalForm.isVisible().catch(() => false)) {
      const technicalChecks = technicalForm.locator('input[type="checkbox"]');
      const technicalCount = await technicalChecks.count();
      for (let index = 0; index < technicalCount; index += 1) {
        const checkbox = technicalChecks.nth(index);
        if (await checkbox.isEnabled().catch(() => false)) {
          await checkbox.check();
        }
      }
      await technicalForm.locator('button#simpan').click();
      await activePage.waitForLoadState('domcontentloaded').catch(() => null);
    }
    await activePage.locator('a[href="#harga"]').click();
    const priceForm = activePage.locator('form[action*="checklist_harga"]');
    if (await priceForm.isVisible().catch(() => false)) {
      const priceChecks = priceForm.locator('input[type="checkbox"]');
      const priceCount = await priceChecks.count();
      for (let index = 0; index < priceCount; index += 1) {
        const checkbox = priceChecks.nth(index);
        if (await checkbox.isEnabled().catch(() => false)) {
          await checkbox.check();
        }
      }
      await priceForm.locator('input[type="radio"][name="lulus"][value="true"]').check();
      await priceForm.locator('button#simpan').click();
      await activePage.waitForLoadState('domcontentloaded').catch(() => null);
    }
    await activePage.screenshot({ path: '/tmp/flow3-current-price-tab.png', fullPage: true });
    fs.writeFileSync('/tmp/flow3-current-price-tab.html', await activePage.content());
    await activePage.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    await activePage.screenshot({ path: '/tmp/flow3-current-evaluation-after.png', fullPage: true });
    fs.writeFileSync('/tmp/flow3-current-evaluation-after.html', await activePage.content());
  } finally {
    await context.close();
  }
});
