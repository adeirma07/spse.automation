import { chromium } from '@playwright/test';

const targetUrl = process.argv[2];

(async () => {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Otomatis klik OK/Accept pada setiap dialog (alert/confirm/prompt)
  page.on('dialog', async (dialog) => {
    console.log(`[Auto OK] Dialog terdeteksi: "${dialog.message()}" (${dialog.type()}) -> Accepted`);
    await dialog.accept();
  });

  if (targetUrl) {
    console.log(`Membuka URL: ${targetUrl}`);
    await page.goto(targetUrl);
  }

  console.log('Playwright Inspector aktif. Silakan lakukan interaksi di browser...');
  await page.pause();

  await browser.close();
})();
