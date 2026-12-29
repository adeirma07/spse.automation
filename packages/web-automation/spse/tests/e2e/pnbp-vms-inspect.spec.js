import fs from 'node:fs/promises';
import { test } from '@playwright/test';
import { loginTenderActor } from '../../tender/session.js';
import { ProviderPaymentCompletionPage } from '../../pom/paket/provider-payment-completion.page.js';

for (const number of (process.env.SPSE_PNBP_ACTORS || '17').split(',')) {
  test(`Inspeksi invoice PNBP VMS penyedia${number}`, { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
    test.skip(process.env.SPSE_PNBP_VMS_INSPECT !== 'true', 'Pemeriksaan baca saja VMS');
    test.setTimeout(300000);
    process.env.SPSE_UI_MODE = 'new';
    process.env.SPSE_TENDER_PROVIDER_USERNAME = `akunpengadaan${number}@mailnesia.com`;
    process.env.SPSE_TENDER_PROVIDER_DISPLAY_NAME = '*';
    const context = await browser.newContext({
      storageState: {
        cookies: [],
        origins: []
      },
      timezoneId: 'Asia/Jakarta',
      recordVideo: {
        dir: testInfo.outputPath('videos'),
        size: {
          width: 1280,
          height: 720
        }
      },
    });
    let page = await context.newPage();
    const observations = [];
    const observe = async label => {
      const screenshot = testInfo.outputPath(`${number}-${label}.png`);
      await page.screenshot({
        path: screenshot,
        fullPage: true
      });
      const observation = {
        label,
        url: new URL(page.url()).origin + new URL(page.url()).pathname,
        text: (await page.locator('body').innerText()).slice(0, 35000),
        links: await page.locator('a[href]').evaluateAll(elements => elements.filter(e => e.getClientRects().length).map(e => ({
          text: e.innerText,
          href: new URL(e.href).origin + new URL(e.href).pathname
        }))),
        buttons: await page.getByRole('button').allTextContents(),
        screenshot,
        verifiedAt: new Date().toISOString(),
      };
      observations.push(observation);
      await fs.writeFile(testInfo.outputPath('vms-observations.json'), JSON.stringify({
        provider: number,
        observations
      }, null, 2));
      await testInfo.attach(label, {
        path: screenshot,
        contentType: 'image/png'
      });
      process.stdout.write(`${JSON.stringify({
        provider: number,
        label,
        url: observation.url,
        text: observation.text.slice(0, 1500),
        links: observation.links.filter(link => /vms|penyedia|transaksi|pnbp|akses|pengaturan/i.test(link.text))
      })}\n`);
    };
    try {
      page = await loginTenderActor(page, 'provider');
      page = await new ProviderPaymentCompletionPage(page).openStagingSellerPlatform();
      await observe('vms-landing');
      await page.getByText('Transaksi', { exact: true }).first().click();
      const directPnbp = page.getByRole('link', { name: /^Riwayat PNBP$/i }).first();
      if (await directPnbp.isVisible()) {
        await directPnbp.click();
        await page.getByText('Info Order / Pesanan', { exact: true }).first()
          .waitFor({
            state: 'visible',
            timeout: 30000
          });
        await observe('invoice-pnbp');
        return;
      }
      const transaction = page.getByRole('link', { name: /^Transaksi$/i })
        .or(page.getByRole('button', { name: /^Transaksi$/i })).first();
      await transaction.waitFor({
        state: 'visible',
        timeout: 30000
      }).catch(() => {});
      if (!await transaction.isVisible()) throw new Error('Menu Transaksi belum ditemukan. Lihat vms-landing.');
      await transaction.click();
      await observe('transaksi');
      const pnbp = page.getByRole('link', { name: /Riwayat.*PNBP|Tagihan.*PNBP|^PNBP$/i })
        .or(page.getByRole('button', { name: /Riwayat.*PNBP|Tagihan.*PNBP|^PNBP$/i })).first();
      if (await pnbp.isVisible()) {
        await pnbp.click();
        await observe('invoice-pnbp');
      }
    } finally {
      const pages = context.pages();
      for (let index = 0; index < pages.length; index++) {
        if (pages[index].isClosed()) continue;
        page = pages[index];
        await observe(`final-${index}`).catch(() => {});
      }
      const videos = pages.map(p => p.video()).filter(Boolean);
      await context.close();
      for (let i = 0; i < videos.length; i++) await testInfo.attach(`video-${i}`, {
        path: await videos[i].path(),
        contentType: 'video/webm'
      });
      await testInfo.attach('vms-observations', {
        path: testInfo.outputPath('vms-observations.json'),
        contentType: 'application/json'
      }).catch(() => {});
    }
  });
}
