import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from '@playwright/test';

test('Flow 3 classification locator excludes the footer timezone combobox', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <main id="main">
        <section class="select__control">
          <input id="business-type" role="combobox" />
        </section>
        <section class="select__control">
          <input id="classification-source" role="combobox" />
        </section>
        <section class="select__control">
          <input id="qualification-classification" role="combobox" />
        </section>
      </main>
      <footer>
        <input id="react-select-footer-timezone-input" role="combobox" />
      </footer>
    `);

    const classification = page.locator('main, #main').first().locator(
      '.select__control input[role="combobox"]'
    ).last();
    assert.equal(await classification.getAttribute('id'), 'qualification-classification');
  } finally {
    await browser.close();
  }
});
