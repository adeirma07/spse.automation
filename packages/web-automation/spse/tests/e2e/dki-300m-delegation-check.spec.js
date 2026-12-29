import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';

test('RUP DKI 50391077 HPS 300 juta ditolak UKPBJ dan tersedia pilihan PP', { tag: ['@QA-T1', '@e2e'] }, async ({
  loginPage, userPPK, spseBaseUrl
}, testInfo) => {
  test.skip(!process.env.SPSE_DELEGATION_CHECK_DIR, 'Pemeriksaan draft QA eksplisit.');
  test.setTimeout(240000);
  const dir = process.env.SPSE_DELEGATION_CHECK_DIR;
  const draft = JSON.parse(fs.readFileSync(path.join(dir, 'draft-checkpoint.json')));
  const page = await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT
  });
  await page.goto(new URL(`/spse/paketnontender/${draft.packageId}/edit?step=3`, spseBaseUrl).href, { waitUntil: 'domcontentloaded' });
  const role = page.getByRole('combobox', { name: /Jenis Penanggung Jawab/i });
  await role.click();
  await page.getByRole('option', { name: /^Kepala UKPBJ\b/ }).click();
  await page.getByRole('button', {
    name: 'Pilih Kepala UKPBJ',
    exact: true
  }).click();
  const dialog = page.getByRole('dialog', { name: 'Pilih Kepala UKPBJ' });
  const row = dialog.getByRole('row').filter({ hasText: process.env.SPSE_UKPBJ_DISPLAY_NAME });
  const responsePromise = page.waitForResponse(async response => {
    if (response.request().method() !== 'POST') return false;
    try {
      return JSON.stringify(await response.json()).includes('OapHpsBelowLimit');
    } catch {
      return false;
    }
  });
  await row.getByRole('button', {
    name: 'Pilih',
    exact: true
  }).click();
  const response = await responsePromise;
  const body = await response.json();
  const expected = 'HPS Rp300.000.000 kurang dari Rp1.000.000.000 untuk UKPBJ/Pokja. Sesuaikan HPS atau ubah delegasi ke PP.';
  expect(JSON.stringify(body)).toContain(expected);
  await expect(page.getByText(expected, { exact: true }).first()).toBeVisible();
  await page.screenshot({
    path: path.join(dir, 'ukpbj-rejected.png'),
    fullPage: true
  });
  await testInfo.attach('UKPBJ ditolak', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png'
  });
  await dialog.getByRole('button', {
    name: 'Batal',
    exact: true
  }).click();
  await role.click();
  const options = await page.getByRole('option').allTextContents();
  expect(options.some(x => /Pejabat Pengadaan/.test(x))).toBe(true);
  await page.getByRole('option', { name: /^Pejabat Pengadaan\b/ }).click();
  await expect(page.getByRole('button', { name: /Pilih Pejabat Pengadaan/ })).toBeVisible();
  await page.screenshot({
    path: path.join(dir, 'pp-option-available.png'),
    fullPage: true
  });
  fs.writeFileSync(path.join(dir, 'delegation-result.json'), JSON.stringify({
    rup: '50391077',
    hps: 300000000,
    packageId: draft.packageId,
    code: 'OapHpsBelowLimit',
    message: expected,
    response: body,
    availableRoles: options,
    ppOptionAvailable: true,
    ppAssigned: false,
    verifiedAt: new Date().toISOString()
  }, null, 2));
});
