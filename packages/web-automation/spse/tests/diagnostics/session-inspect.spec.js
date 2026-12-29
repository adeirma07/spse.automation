import { test, expect } from '../../fixtures/base.fixture.js';

test('inspect table elements in Manajemen Akses', { tag: ['@QA-T1', '@e2e'] }, async ({
  page,
  loginPage,
  userPPK,
  spseBaseUrl,
}, testInfo) => {
  test.setTimeout(180000);
  const activePage = await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl);

  // Click DAFTAR PAKET -> Non Tender -> Buat Paket
  await activePage.getByRole('link', { name: /DAFTAR PAKET/i }).first().click();
  await activePage.waitForTimeout(1000);

  await activePage.getByRole('link', { name: 'Non Tender' }).first().click();
  await activePage.waitForTimeout(1000);

  const buatPaketBtn = activePage.locator('a.btn-success, a:has-text("Buat Paket")').first();
  await buatPaketBtn.click();
  await activePage.waitForTimeout(3000);

  console.log('URL after Buat Paket:', activePage.url());

  // If on register-spa / INAPROC login
  if (activePage.url().includes('register-spa')) {
    const emailInput = activePage.locator('input[name="email"], input[type="text"]').first();
    if (await emailInput.isVisible({ timeout: 5000 })) {
      await emailInput.fill(userPPK.username);
      await activePage.locator('#login-btn, button[type="submit"]').first().click();
      await activePage.waitForTimeout(2000);
    }
  }

  // Bypass security key
  for (let i = 0; i < 3; i++) {
    const bypassKey = activePage.getByRole('button', { name: /Lanjutkan tanpa Security Key/i });
    if (await bypassKey.isVisible({ timeout: 4000 }).catch(() => false)) {
      await bypassKey.click({ force: true });
      await activePage.waitForTimeout(1500);
    }
  }

  console.log('URL on account.eproc.dev:', activePage.url());

  // Click Manajemen Akses
  const accessLink = activePage.getByRole('link', { name: 'Manajemen Akses' });
  if (await accessLink.isVisible({ timeout: 6000 })) {
    await accessLink.click();
    await activePage.waitForTimeout(2000);
  }

  const rows = await activePage.evaluate(() => {
    const trs = Array.from(document.querySelectorAll('table tbody tr'));
    return trs.map(tr => ({
      text: tr.textContent?.trim().replace(/\s+/g, ' '),
      cells: Array.from(tr.querySelectorAll('td')).map(td => ({
        text: td.textContent?.trim(),
        html: td.innerHTML,
        tag: td.firstElementChild?.tagName,
        className: td.firstElementChild?.className,
      })),
    }));
  });
  console.log('Rows in table:', JSON.stringify(rows, null, 2));

  // Test clicking row
  const cirebonRow = activePage.locator('tr').filter({ hasText: /KOTA CIREBON/i }).first();
  await cirebonRow.click();
  await activePage.waitForTimeout(1000);

  const selBtn = activePage.getByRole('button', {
    name: 'Selanjutnya',
    exact: true
  });
  console.log('Is Selanjutnya enabled before click?', await selBtn.isEnabled());
  await selBtn.click();
  await activePage.waitForTimeout(3000);
  console.log('URL after Selanjutnya:', activePage.url());
});
