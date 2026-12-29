/* eslint-disable playwright/no-force-option, playwright/no-wait-for-timeout */
import { test, expect } from '../../fixtures/base.fixture.js';
import fs from 'fs';
import path from 'path';

test('inspect halaman pembuatan paket Tender', { tag: ['@QA-T2', '@e2e'] }, async ({
  page,
  loginPage,
  userPPK,
  spseBaseUrl,
}, testInfo) => {
  await loginPage.login(
    userPPK.username,
    userPPK.password,
    spseBaseUrl
  );
  await page.getByRole('link', { name: /DAFTAR PAKET/i }).first().click();

  const tenderLink = page.getByRole('link', {
    name: 'Tender',
    exact: true
  }).first();
  await tenderLink.waitFor({
    state: 'visible',
    timeout: 15000
  });
  await tenderLink.click();

  const buatPaketLink = page.getByRole('link', {
    name: 'Buat Paket',
    exact: true
  }).first();
  await buatPaketLink.waitFor({
    state: 'visible',
    timeout: 15000
  });
  await buatPaketLink.click();
  await page.waitForLoadState('domcontentloaded');

  const satkerSelect = page.locator('#satker, select[name="satkerId"]').first();
  const methodSelect = page.locator(
    '#metodepemilihan, select[name="metodePemilihan"]'
  ).first();
  await satkerSelect.selectOption({ label: 'DINAS LINGKUNGAN HIDUP' }, { force: true });
  await satkerSelect.dispatchEvent('change');
  await methodSelect.selectOption({ label: 'Tender' }, { force: true });
  await methodSelect.dispatchEvent('change');

  const updateRup = page.getByText('Update RUP', { exact: true }).first();
  await updateRup.click();
  await page.waitForTimeout(3000);

  const diagnostic = await page.evaluate(() => ({
    url: location.href,
    selects: Array.from(document.querySelectorAll('select')).map((select) => ({
      id: select.id,
      name: select.getAttribute('name'),
      options: Array.from(select.options).map((option) => ({
        label: option.textContent?.trim(),
        value: option.value,
        selected: option.selected,
      })),
    })),
    headers: Array.from(document.querySelectorAll('table thead th'))
      .map((element) => element.textContent?.trim()),
    rows: Array.from(document.querySelectorAll('table tbody tr'))
      .map((row) => row.textContent?.replace(/\s+/g, ' ').trim())
      .filter(Boolean),
    actions: Array.from(document.querySelectorAll('a, button'))
      .filter((element) => /update|buat paket/i.test(element.textContent || ''))
      .map((element) => element.outerHTML),
  }));

  expect(diagnostic.selects.length).toBeGreaterThan(0);
  const outputPath = testInfo.outputPath('tender-page-diagnostic.json');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(diagnostic, null, 2));
  await testInfo.attach('tender-page-diagnostic', {
    path: outputPath,
    contentType: 'application/json',
  });
});
