import fs from 'node:fs/promises';
import { test } from '@playwright/test';
import { loginTenderActor } from '../../tender/session.js';
import { env } from '../../../../common-module/config/index.js';

test('SPSE-5895 kesiapan akun dan bukti PNBP Cirebon', { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
  test.skip(process.env.SPSE_PNBP_INSPECT !== 'true', 'Pemeriksaan khusus PNBP');
  test.setTimeout(900000);
  process.env.SPSE_UI_MODE = 'new';
  process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
  process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
  process.env.SPSE_UKPBJ_ORGANIZATION = 'KOTA CIREBON';
  process.env.SPSE_POKJA_ORGANIZATION = 'KOTA CIREBON';
  process.env.SPSE_PPK_ORGANIZATION = 'KOTA CIREBON';
  process.env.SPSE_PPK_WORK_UNIT = 'DINAS PERHUBUNGAN';
  const report = [];
  const originalUsername = process.env.SPSE_TENDER_PROVIDER_USERNAME;
  const originalDisplay = process.env.SPSE_TENDER_PROVIDER_DISPLAY_NAME;
  try {
    const identities = process.env.SPSE_PNBP_ACTORS?.split(',') || ['ppk', 'kuppbj', 'pokja1', 'pokja2', 'pokja3', '17', '24', '22', '25'];
    for (const identity of identities) {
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
        }
      });
      let page = await context.newPage();
      const entry = {
        identity,
        status: 'Blocked',
        verifiedAt: new Date().toISOString()
      };
      try {
        const provider = /^\d+$/.test(identity);
        if (provider) {
          process.env.SPSE_TENDER_PROVIDER_USERNAME = `akunpengadaan${identity}@mailnesia.com`;
          process.env.SPSE_TENDER_PROVIDER_DISPLAY_NAME = '';
        }
        page = await loginTenderActor(page, provider ? 'provider' : identity);
        entry.url = page.url();
        entry.text = (await page.locator('body').innerText()).slice(0, 20000);
        entry.status = 'Login terverifikasi';
        entry.screenshot = testInfo.outputPath(`${identity}-landing.png`);
        await page.screenshot({
          path: entry.screenshot,
          fullPage: true
        });
        await testInfo.attach(`${identity}-landing`, {
          path: entry.screenshot,
          contentType: 'image/png'
        });
        entry.links = await page.locator('a[href]').evaluateAll(els => els.map(e => ({
          text: e.innerText,
          href: e.href
        })).filter(x => /PNBP|tagihan|kontrak|paket/i.test(x.text)).slice(0, 70));
      } catch (error) {
        entry.error = error.message.slice(0, 1500);
        await page.screenshot({
          path: testInfo.outputPath(`${identity}-blocked.png`),
          fullPage: true
        }).catch(() => {});
      } finally {
        const video = page.video();
        await context.close();
        if (video) {
          entry.video = await video.path();
          await testInfo.attach(`${identity}-video`, {
            path: entry.video,
            contentType: 'video/webm'
          });
        }
        report.push(entry);
        await fs.writeFile(testInfo.outputPath('readiness.json'), JSON.stringify(report, null, 2));
        process.stdout.write(`${JSON.stringify({
          identity,
          status: entry.status,
          error: entry.error,
          url: entry.url
        })}\n`);
      }
    }
  } finally {
    process.env.SPSE_TENDER_PROVIDER_USERNAME = originalUsername;
    if (originalDisplay === undefined) delete process.env.SPSE_TENDER_PROVIDER_DISPLAY_NAME;
    else process.env.SPSE_TENDER_PROVIDER_DISPLAY_NAME = originalDisplay;
    await testInfo.attach('readiness', {
      path: testInfo.outputPath('readiness.json'),
      contentType: 'application/json'
    });
  }
});
