import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FormPaketPage } from '../../pom/paket/form-paket.page.js';

const draftUrl = process.env.SPSE_DRAFT_URL;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const testPdf = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);

test.describe('SPSE upload request capture', () => {
  test('capture one successful manual document upload', async ({ page }, testInfo) => {
    test.setTimeout(10 * 60 * 1000);
    test.skip(
      !draftUrl,
      'Set SPSE_DRAFT_URL ke URL draft paket pada Step 2 sebelum menjalankan capture.'
    );

    const capturedRequests = [];

    page.on('response', async (response) => {
      const request = response.request();
      if (request.method() === 'GET'
        || !response.url().includes('/spse/dokumennontender/')) {
        return;
      }

      capturedRequests.push({
        timestamp: new Date().toISOString(),
        method: request.method(),
        url: response.url(),
        status: response.status(),
        requestHeaders: redactHeaders(await request.allHeaders()),
        multipartFields: extractMultipartFields(
          request.postData() || ''
        ),
        responseContentType: (await response.allHeaders())['content-type'] || '',
        responsePreview: redactText(
          await response.text().catch(() => '')
        ).slice(0, 4000),
      });
    });

    await page.goto(draftUrl, { waitUntil: 'domcontentloaded' });
    if (process.env.SPSE_CAPTURE_AUTO === 'complete-step3') {
      const formPaket = new FormPaketPage(page);
      await formPaket.selectPejabatAndSubmit(testPdf);
      await expect(page.getByRole('link', {
        name: 'DAFTAR PAKET',
        exact: true
      })).toBeVisible();
      return;
    }

    if (process.env.SPSE_CAPTURE_AUTO === 'inspect-step3') {
      const rawHtml = await page.request.get(page.url())
        .then((response) => response.text());
      const diagnostic = await page.evaluate(() => ({
        pageUrl: location.href,
        fileInputs: Array.from(document.querySelectorAll('input[type="file"]'))
          .map((element) => ({
            outerHTML: element.outerHTML,
            parentHTML: element.parentElement?.parentElement?.outerHTML || '',
            data: { ...element.dataset },
          })),
        scriptSources: Array.from(document.querySelectorAll('script[src]'))
          .map((script) => script.src),
        scripts: Array.from(document.querySelectorAll('script'))
          .map((script) => script.textContent || '')
          .filter((content) => /fileupload|uploadFlow|kirimEmail|nota/i.test(content)),
        disabledButtons: Array.from(document.querySelectorAll('button:disabled'))
          .map((element) => element.outerHTML),
        selects: Array.from(document.querySelectorAll('select'))
          .map((element) => element.outerHTML),
        actions: Array.from(document.querySelectorAll('a, button'))
          .filter((element) => /penanggung|ukpbj|pejabat|pilih|kirim|simpan/i.test(
            element.textContent || ''
          ))
          .map((element) => element.outerHTML),
      }));
      diagnostic.rawUploadSnippets = Array.from(
        rawHtml.matchAll(/.{0,1500}(?:uploadFlow|fileupload|kirimEmail|penanggung|ukpbj|simpan).{0,3000}/gis)
      ).map((match) => match[0]);
      const diagnosticPath = testInfo.outputPath('step3-upload-diagnostic.json');
      fs.mkdirSync(path.dirname(diagnosticPath), { recursive: true });
      fs.writeFileSync(diagnosticPath, JSON.stringify(diagnostic, null, 2));
      await testInfo.attach('step3-upload-diagnostic', {
        path: diagnosticPath,
        contentType: 'application/json',
      });
      return;
    }

    await expect(page.getByText('Dokumen Persiapan', { exact: false }).first()).toBeVisible();

    if (process.env.SPSE_CAPTURE_AUTO === 'upload') {
      const formPaket = new FormPaketPage(page);
      const documents = [
        {
          link: /Kerangka Acuan Kerja \(KAK\)\//,
          action: 'spekPpkSubmit',
        },
        {
          link: /Rancangan Kontrak/,
          action: 'uploadSskkSubmit',
        },
        {
          link: /Uraian Singkat Pekerjaan/,
          action: 'uploadUraianSubmit',
        },
      ];
      for (const document of documents) {
        await formPaket.uploadModalDokumen(
          document.link,
          testPdf,
          document.action
        );
        const partialUrl = await page.getByRole('link', { name: document.link }).getAttribute('href');
        const partialHtml = await page.request.get(
          new URL(partialUrl, page.url()).toString()
        ).then((response) => response.text());
        expect(partialHtml).toContain(path.basename(testPdf));
      }
      return;
    }

    if (process.env.SPSE_CAPTURE_AUTO === 'inspect') {
      const documentPartials = await page.locator('a').evaluateAll(
        async (links) => {
          const targets = links
            .filter((link) => /Kerangka Acuan Kerja|Rancangan Kontrak|Uraian Singkat Pekerjaan/i.test(
              link.textContent || ''
            ))
            .map((link) => ({
              text: (link.textContent || '').trim(),
              href: link.href,
            }));

          return Promise.all(targets.map(async (target) => {
            const html = await fetch(target.href, { credentials: 'same-origin' }).then((response) => response.text());
            const document = new DOMParser().parseFromString(html, 'text/html');
            return {
              ...target,
              scripts: Array.from(document.querySelectorAll('script'))
                .map((script) => script.textContent || '')
                .filter((content) => /uploadFlow|Submit/i.test(content)),
            };
          }));
        }
      );
      await page.getByRole('link', { name: /Kerangka Acuan Kerja \(KAK\)\// }).click();
      const modal = page.locator('.modal:visible').last();
      await page.waitForTimeout(1500);
      const modalVisible = await modal.isVisible().catch(() => false);
      const surface = modalVisible ? modal : page.locator('body');
      const diagnostic = await page.locator('#fileupload').evaluateAll(
        (elements) => elements.map((element) => {
          const jquery = window.jQuery;
          const data = jquery ? jquery(element).data() : {};
          return {
            visible: Boolean(element.offsetWidth || element.offsetHeight),
            outerHTML: element.outerHTML,
            dataKeys: Object.keys(data || {}),
            options: data?.blueimpFileupload?.options || null,
            jqueryAvailable: Boolean(jquery),
            pluginAvailable: Boolean(jquery?.fn?.fileupload),
          };
        })
      );
      const scriptSnippets = (await page.locator('script').allTextContents())
        .filter((content) => /fileupload|spekppk|uploadsskk/i.test(content))
        .map((content) => content.slice(0, 5000));
      const diagnosticPath = testInfo.outputPath('upload-plugin-diagnostic.json');
      fs.mkdirSync(path.dirname(diagnosticPath), { recursive: true });
      fs.writeFileSync(diagnosticPath, JSON.stringify({
        pageUrl: page.url(),
        modalVisible,
        surfaceText: (await surface.innerText()).slice(0, 10000),
        surfaceHtml: (await surface.innerHTML()).slice(0, 40000),
        diagnostic,
        scriptSnippets,
        documentPartials,
      }, null, 2));
      await testInfo.attach('upload-plugin-diagnostic', {
        path: diagnosticPath,
        contentType: 'application/json',
      });
      return;
    }

    // Gunakan Playwright Inspector untuk melakukan tepat satu upload manual.
    // Klik Resume setelah file terlihat di tabel modal.
    await page.pause();

    expect(
      capturedRequests,
      'Tidak ada request upload tertangkap. Lakukan satu upload manual sebelum menekan Resume.'
    ).not.toHaveLength(0);

    const capturePath = testInfo.outputPath('upload-capture.json');
    fs.mkdirSync(path.dirname(capturePath), { recursive: true });
    fs.writeFileSync(
      capturePath,
      JSON.stringify(capturedRequests, null, 2)
    );
    await testInfo.attach('upload-capture', {
      path: capturePath,
      contentType: 'application/json',
    });
  });
});

function extractMultipartFields(postData) {
  const fields = [];
  const dispositionPattern = /Content-Disposition:\s*form-data;\s*name="([^"]+)"(?:;\s*filename="([^"]*)")?/gi;
  for (const match of postData.matchAll(dispositionPattern)) {
    fields.push({
      name: match[1],
      fileName: match[2] || null,
    });
  }
  return fields;
}

function redactHeaders(headers) {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key,
      /authorization|cookie|token|secret/i.test(key)
        ? '[REDACTED]'
        : value,
    ])
  );
}

function redactText(value) {
  return value
    .replace(/(token|secret|password)["'=:\s]+[^"'\s<]+/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]');
}
