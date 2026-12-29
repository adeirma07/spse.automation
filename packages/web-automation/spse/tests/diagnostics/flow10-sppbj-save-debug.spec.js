import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow10Data } from '../../fixtures/data/flow10.data.js';

test('debug SPPBJ submit response', async ({ browser }) => {
  test.setTimeout(300000);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(process.env.SPSE_PACKAGE_MANIFEST), 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();
  const events = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') events.push({ type: 'request', url: request.url(), method: request.method(), postData: request.postData() });
  });
  page.on('response', async (response) => {
    if (response.request().method() === 'POST') events.push({ type: 'response', url: response.url(), status: response.status(), location: response.headers().location || null });
  });
  try {
    const login = new LoginPage(page);
    const activePage = await login.login(
      process.env.SPSE_FLOW10_PPK_USERNAME
        || process.env.SPSE_PPK_PP_USERNAME,
      process.env.SPSE_FLOW10_PPK_PASSWORD
        || process.env.SPSE_PPK_PP_PASSWORD,
      env.SPSE_PLATFORM.BASE_URL,
      {
        organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION
          || 'DINAS PERHUBUNGAN',
      }
    );
    await new TrainingSessionPage(activePage).activateAndSetTime(25, flow10Data.sppbjTime);
    await activePage.goto(new URL(`/spse/sppbj-pl/sppbjppkpl?plId=${manifest.procurementPackageId}`, activePage.url()).href, { waitUntil: 'domcontentloaded' });
    const form = activePage.locator('#formSppbj');
    await form.locator('input[name="sppbj.sppbj_no"]').fill(flow10Data.sppbjNumber);
    await form.locator('input[name="sppbj.sppbj_lamp"]').fill(flow10Data.attachmentDescription);
    const dateInput = form.locator('input[name="sppbj.sppbj_tgl_kirim"]');
    await dateInput.click();
    await dateInput.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await dateInput.type(flow10Data.date);
    await dateInput.press('Tab');
    await form.locator('input[name="sppbj.sppbj_kota"]').fill(flow10Data.city);
    await form.locator('input[name="sppbj.jabatan_ppk_sppbj"]').fill(flow10Data.ppkTitle);
    await form.locator('input[name="sppbj.alamat_satker"]').fill(flow10Data.satkerAddress);
    await form.locator('input[name="sppbj.jaminan_pelaksanaan"]').fill(flow10Data.guaranteeValue);
    await form.locator('input[name="sppbj.masa_berlaku_jaminan"]').fill(flow10Data.guaranteeDays);
    await activePage.screenshot({ path: '/tmp/flow10-sppbj-debug-before.png', fullPage: true });
    const submitResponsePromise = activePage.waitForResponse(
      (response) => response.url().includes('/spse/sppbj-pl/simpansppbjpl'),
      { timeout: 30000 }
    ).catch(() => null);
    await activePage.locator('button[name="simpan"]').click();
    await activePage.waitForTimeout(3000);
    const confirmation = activePage.locator('#confirmation').getByRole('button', { name: 'Ya', exact: true });
    if (await confirmation.isVisible().catch(() => false)) {
      await confirmation.click({ force: true });
    }
    const submitResponse = await submitResponsePromise;
    if (!submitResponse && activePage.url().includes('/sppbjppkpl')) {
      await activePage.locator('#formSppbj').evaluate((form) => HTMLFormElement.prototype.submit.call(form));
    }
    await activePage.waitForTimeout(8000);
    await activePage.screenshot({ path: '/tmp/flow10-sppbj-debug-after.png', fullPage: true });
    fs.writeFileSync('/tmp/flow10-sppbj-debug.json', JSON.stringify({
      url: activePage.url(),
      title: await activePage.title(),
      bodyText: ((await activePage.locator('body').innerText()) || '').replace(/\s+/g, ' ').trim(),
      events,
    }, null, 2));
  } finally {
    await context.close();
  }
});
