import { test, expect } from '../../fixtures/base.fixture.js';
import fs from 'fs';

test('inspect logged in PPK Non-Tender page', { tag: ['@QA-T1', '@e2e'] }, async ({
  page,
  loginPage,
  userPPK,
  spseBaseUrl,
}, testInfo) => {
  test.setTimeout(180000);
  const activePage = await loginPage.login(
    userPPK.username,
    userPPK.password,
    spseBaseUrl
  );

  await activePage.waitForTimeout(2000);
  console.log('Logged in URL:', activePage.url());

  const daftarPaketLink = activePage.getByRole('link', { name: /DAFTAR PAKET/i }).first();
  await daftarPaketLink.click();
  await activePage.waitForTimeout(1500);

  const nonTenderLink = activePage.getByRole('link', { name: 'Non Tender' }).first();
  await nonTenderLink.click();
  await activePage.waitForTimeout(2000);
  console.log('Non Tender list URL:', activePage.url());

  const linksOnPage = await activePage.evaluate(() => {
    return Array.from(document.querySelectorAll('a, button')).map((el) => ({
      tag: el.tagName,
      text: el.textContent?.trim(),
      href: el.getAttribute('href'),
      id: el.id,
      className: el.className,
    })).filter((l) => /paket|buat|tambah/i.test(l.text || '') || /paket|tambah/i.test(l.href || ''));
  });

  console.log('Links matching paket/buat/tambah:', JSON.stringify(linksOnPage, null, 2));

  const buatPaketBtn = activePage.locator('a, button').filter({ hasText: /^Buat Paket$/i }).first();
  console.log('Buat paket visible:', await buatPaketBtn.isVisible());
  if (await buatPaketBtn.isVisible()) {
    console.log('Buat paket href:', await buatPaketBtn.getAttribute('href'));
    await buatPaketBtn.click();
    await activePage.waitForTimeout(3000);
    console.log('URL after clicking Buat Paket:', activePage.url());
  }

  const formDiagnostic = await activePage.evaluate(() => ({
    url: location.href,
    title: document.title,
    selects: Array.from(document.querySelectorAll('select')).map((s) => ({
      id: s.id,
      name: s.getAttribute('name'),
      options: Array.from(s.options).map((o) => ({
        label: o.textContent?.trim(),
        value: o.value,
      })),
    })),
    bodyText: document.body.innerText.slice(0, 1000),
  }));

  console.log('Form Diagnostic:', JSON.stringify(formDiagnostic, null, 2));
});
