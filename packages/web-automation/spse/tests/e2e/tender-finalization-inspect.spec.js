/* eslint-disable test-tagging/require-valid-tag, no-console -- Opt-in read-only UI diagnostics emit sanitized form metadata. */
import { test } from '@playwright/test';
import fs from 'node:fs';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { loginTenderActor } from '../../tender/session.js';
import { env } from '../../../../common-module/config/index.js';

test('Inspect finalization forms without submitting', async ({ browser }) => {
  test.skip(process.env.SPSE_TENDER_INSPECT_FINALIZATION !== 'true');
  test.setTimeout(300000);
  const scenario = createTenderWorkflowData();
  const state = JSON.parse(fs.readFileSync(scenario.manifestFile));
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta',
    viewport: {
      width: 1470,
      height: 798
    },
    permissions: ['geolocation', 'local-network-access']
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'pokja1');
    const requests = [];
    page.on('response', response => {
      if (new URL(response.url()).pathname.includes('/berita_acara/')) requests.push({
        url: response.url(),
        status: response.status(),
        ajax: response.request().headers()['x-requested-with'] || null,
        ray: response.headers()['cf-ray']
      });
    });
    for (const kind of ['UPLOAD_BA_EVALUASI_PENAWARAN', 'UPLOAD_BA_HASIL_LELANG']) {
      await page.goto(new URL(`/spse/lelang/${state.tenderId}`, state.baseUrl).href);
      const upload = page.locator(`a.btn-ba[value="${kind}"][data-aksi="upload"]`);
      await upload.click();
      await page.waitForTimeout(2000);
      const result = await page.evaluate(() => ({
        dialog: document.querySelector('.modal.in, .modal.show')?.innerText || '',
        forms: [...document.forms].filter(form => !/logout/i.test(form.action)).map(form => ({
          id: form.id,
          action: form.getAttribute('action'),
          method: form.method,
          fields: [...form.querySelectorAll('input,textarea,select,button')].map(input => ({
            tag: input.tagName,
            id: input.id,
            name: input.name,
            type: input.type,
            value: input.type === 'hidden' ? undefined : input.value,
            text: input.tagName === 'BUTTON' ? input.textContent : undefined,
          }))
        }))
      }));
      console.log('BA UI', JSON.stringify({
        kind,
        requests,
        result
      }));
    }
    process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
    process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
    const ppkContext = await browser.newContext({
      ignoreHTTPSErrors: true,
      timezoneId: 'Asia/Jakarta'
    });
    try {
      const ppk = await loginTenderActor(await ppkContext.newPage(), 'ppk');
      const response = await ppk.goto(new URL(`/spse/sppbj/sppbjppk?lelangId=${state.tenderId}`, state.baseUrl).href);
      console.log('PPK eKontrak', JSON.stringify({
        status: response.status(),
        text: (await ppk.locator('body').innerText()).slice(-10000)
      }));
    } finally { await ppkContext.close(); }
  } finally { await context.close(); }
});

test('Inspect persisted e-Kontrak and status without mutation', async ({ browser }) => {
  test.skip(process.env.SPSE_TENDER_INSPECT_ECONTRACT !== 'true');
  test.setTimeout(300000);
  process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
  process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
  const scenario = createTenderWorkflowData();
  const state = JSON.parse(fs.readFileSync(scenario.manifestFile));
  const record = state.evidence.sppbj.serverVerification.record;
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'ppk');
    for (const [kind, url] of [['sppbj', record.detailUrl], ['contract', record.contractUrl]]) {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      const data = await page.evaluate(() => ({
        fields: [...document.querySelectorAll('input,select,textarea')].filter(input => /(?:sppbj_no|tgl_kirim|jaminan_pelaksanaan|kontrak_no|kontrak_tanggal|nilai_pdn|nilai_umk)$/.test(input.name)).map(input => ({
          name: input.name,
          value: input.value
        })),
        actions: [...document.querySelectorAll('a,button')].filter(input => input.getClientRects().length).map(input => input.innerText.trim()).filter(Boolean).filter(text => /Kontrak|Simpan|Cetak|Upload|Unggah|Tanda|TTD|Privy|Kirim/i.test(text)),
      }));
      console.log('PERSISTED', JSON.stringify({
        kind,
        status: response.status(),
        data
      }));
    }
    await page.goto(new URL(`/spse/sppbj/sppbjppk?lelangId=${state.tenderId}`, state.baseUrl).href);
    const row = page.locator('table tbody tr').filter({ hasText: state.evidence.sppbj.sppbjNumber });
    await row.waitFor({ state: 'visible' });
    const headers = await page.locator('table thead th').allInnerTexts();
    const statusIndex = headers.findIndex(text => text.trim() === 'Status');
    const status = row.locator('td').nth(statusIndex).locator('a,button').first();
    await status.click();
    await page.waitForTimeout(1500);
    console.log('STATUS UI', JSON.stringify(await page.evaluate(() => ({
      text: (document.querySelector('[role="dialog"].show, .modal.show') || document.querySelector('main') || document.body).innerText.slice(-6000),
      forms: [...document.forms].filter(form => !/logout/i.test(form.action)).map(form => ({
        id: form.id,
        action: new URL(form.action).pathname,
        method: form.method,
        fields: [...form.querySelectorAll('input:not([type="hidden"]),textarea,select,button')].map(input => ({
          name: input.name,
          id: input.id,
          type: input.type,
          text: input.tagName === 'BUTTON' ? input.textContent : undefined,
          options: input.tagName === 'SELECT' ? [...input.options].map(option => ({
            value: option.value,
            text: option.text
          })) : undefined
        }))
      }))
    }))));
  } finally { await context.close(); }
});

test('Inspect remaining e-Kontrak sections without mutation', async ({ browser }) => {
  test.skip(process.env.SPSE_TENDER_INSPECT_ECONTRACT_PARTS !== 'true');
  test.setTimeout(300000);
  process.env.SPSE_PPK_USERNAME ||= env.SPSE_PLATFORM.USER.PPK.username;
  process.env.SPSE_PPK_PASSWORD ||= env.SPSE_PLATFORM.USER.PPK.password;
  const scenario = createTenderWorkflowData();
  const state = JSON.parse(fs.readFileSync(scenario.manifestFile));
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    timezoneId: 'Asia/Jakarta'
  });
  try {
    const page = await loginTenderActor(await context.newPage(), 'ppk');
    const listUrl = new URL(`/spse/sppbj/sppbjppk?lelangId=${state.tenderId}`, state.baseUrl).href;
    for (const label of ['SSKK', 'SPMK', 'Pembayaran']) {
      await page.goto(listUrl, { waitUntil: 'domcontentloaded' });
      const row = page.locator('table tbody tr').filter({ hasText: state.evidence.sppbj.sppbjNumber });
      const link = row.getByRole('link', {
        name: label,
        exact: true
      });
      const control = await link.evaluate(element => ({
        href: element.getAttribute('href'),
        disabled: element.matches('[disabled],.disabled') || element.getAttribute('aria-disabled') === 'true'
      }));
      if (control.disabled || !control.href || control.href === '#') {
        console.log('SECTION', JSON.stringify({
          label,
          ...control
        }));
        continue;
      }
      await link.click();
      await page.waitForTimeout(1500);
      console.log('SECTION', JSON.stringify(await page.evaluate(sectionLabel => ({
        label: sectionLabel,
        text: (document.querySelector('[role="dialog"].show,.modal.show') || document.querySelector('main') || document.body).innerText.slice(-10000),
        forms: [...document.forms].filter(form => !/logout|AlasanAdendum/.test(form.id + form.action)).map(form => ({
          id: form.id,
          action: new URL(form.action).pathname,
          method: form.method,
          fields: [...form.querySelectorAll('input,textarea,select,button')].filter(input => !/authenticity|token|secret/i.test(input.name)).map(input => ({
            tag: input.tagName,
            name: input.name,
            id: input.id,
            type: input.type,
            value: input.value,
            options: input.tagName === 'SELECT' ? [...input.options].map(option => ({
              value: option.value,
              text: option.text
            })) : undefined
          }))
        }))
      }), label)));
    }
  } finally { await context.close(); }
});
