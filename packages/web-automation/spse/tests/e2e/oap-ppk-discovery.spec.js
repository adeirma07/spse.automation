import { test } from '../../fixtures/base.fixture.js';

test('PPK memeriksa lokasi kontrol OAP pada draft UI baru', { tag: ['@QA-T1', '@e2e'] }, async ({
  spseBaseUrl, userPPK, healthGoodsDirectAppointmentData: data, loginPage,
}, testInfo) => {
  test.setTimeout(240000);
  const id = process.env.SPSE_OAP_DRAFT_ID;
  if (!/^[A-Z0-9]{26}$/.test(id || '')) throw new Error('ID draft OAP wajib valid.');
  await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, { organization: data.selection.loginOrganization, });
  const page = loginPage.page;
  for (const step of [1, 2, 3]) {
    await page.goto(`${new URL(spseBaseUrl).origin}/spse/paketnontender/${id}/edit?step=${step}`, { waitUntil: 'domcontentloaded', });
    await page.getByRole('main').waitFor();
    await page.getByRole('main').locator(step === 1 ? 'textarea, input' : step === 2
      ? 'input, [role="checkbox"], [role="switch"]' : '[role="combobox"], input').first().waitFor({
      state: 'visible',
      timeout: 30000,
    });
    await testInfo.attach(`ppk-step-${step}`, {
      body: await page.getByRole('main').innerText(),
      contentType: 'text/plain',
    });
    await testInfo.attach(`ppk-step-${step}-controls`, {
      body: JSON.stringify(await page.locator('input, button[role="checkbox"], button[role="switch"]').evaluateAll(elements => elements.map(e => ({
        tag: e.tagName,
        type: e.getAttribute('type'),
        name: e.getAttribute('name'),
        id: e.id,
        role: e.getAttribute('role'),
        label: e.getAttribute('aria-label'),
      }))), null, 2),
      contentType: 'application/json',
    });
    await testInfo.attach(`ppk-step-${step}-screenshot`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  }
});
