import fs from 'node:fs';
import path from 'node:path';
import { test } from '../../fixtures/base.fixture.js';

test('OAP PP: baca kandidat PP DKI pada draft QA', { tag: ['@QA-T1', '@e2e'] }, async ({
  loginPage, userPPK, spseBaseUrl
}) => {
  test.skip(!process.env.SPSE_OAP_PP_RUN_DIR, 'Opt-in draft OAP PP.');
  test.setTimeout(240000);
  const dir = process.env.SPSE_OAP_PP_RUN_DIR;
  const draft = JSON.parse(fs.readFileSync(path.join(dir, 'draft-checkpoint.json')));
  const page = await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT
  });
  await page.goto(new URL(`/spse/paketnontender/${draft.packageId}/edit?step=3`, spseBaseUrl).href, { waitUntil: 'domcontentloaded' });
  await page.getByRole('combobox', { name: /Jenis Penanggung Jawab/i }).click();
  await page.getByRole('option', { name: /^Pejabat Pengadaan\b/ }).click();
  await page.getByRole('button', {
    name: 'Pilih Pejabat Pengadaan',
    exact: true
  }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', {
    name: 'Pilih',
    exact: true
  }).first().waitFor({
    state: 'visible',
    timeout: 30000
  });
  fs.writeFileSync(path.join(dir, 'pp-candidates.json'), JSON.stringify({
    body: await dialog.innerText(),
    rows: await dialog.getByRole('row').allInnerTexts(),
    inputs: await dialog.locator('input').evaluateAll(es => es.map(e => ({
      placeholder: e.placeholder,
      role: e.getAttribute('role')
    }))),
    buttons: await dialog.getByRole('button').allTextContents()
  }, null, 2));
  await page.screenshot({
    path: path.join(dir, 'pp-candidates.png'),
    fullPage: true
  });
});
