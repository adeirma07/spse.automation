import fs from 'fs';
import path from 'path';
import { test, expect } from '../../fixtures/base.fixture.js';

test('inspect form paket Tender setelah memilih RUP', { tag: ['@QA-T2', '@e2e'] }, async ({
  loginPage,
  userPPK,
  spseBaseUrl,
  tenderData,
  tenderPage,
  formPaketPage,
}, testInfo) => {
  test.setTimeout(180000);

  await loginPage.login(
    userPPK.username,
    userPPK.password,
    spseBaseUrl
  );
  await tenderPage.navigateToBuatPaket();
  await tenderPage.selectSatkerAndMetode(tenderData.selection);
  const selectedRup = await tenderPage.selectRencanaAndCreatePaket({
    rupIndex: tenderData.selection.rupIndex,
    metodeLabel: tenderData.selection.metodeLabel,
  });

  await formPaketPage.fillNamaPaket(
    tenderData.package.createName(selectedRup)
  );
  const page = tenderPage.getActivePage();
  await page.bringToFront();
  await page.waitForLoadState('domcontentloaded');
  const diagnostic = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    inputs: Array.from(document.querySelectorAll('input, textarea, select'))
      .map((element) => ({
        tag: element.tagName,
        id: element.id,
        name: element.getAttribute('name'),
        type: element.getAttribute('type'),
        value: element.value,
      })),
    links: Array.from(document.querySelectorAll('a'))
      .map((element) => ({
        text: element.textContent?.replace(/\s+/g, ' ').trim(),
        href: element.getAttribute('href'),
      }))
      .filter((item) => item.text),
    buttons: Array.from(document.querySelectorAll('button, input[type="submit"]'))
      .map((element) => ({
        text: element.textContent?.replace(/\s+/g, ' ').trim()
          || element.getAttribute('value'),
        id: element.id,
        name: element.getAttribute('name'),
      })),
    tableHeaders: Array.from(document.querySelectorAll('table thead th'))
      .map((element) => element.textContent?.replace(/\s+/g, ' ').trim()),
  }));
  const documentPages = {};
  for (const link of diagnostic.links.filter((item) =>
    item.href?.startsWith('/spse/dokumen/')
  )) {
    const response = await page.request.get(
      new URL(link.href, page.url()).toString()
    );
    const html = await response.text();
    documentPages[link.text] = {
      status: response.status(),
      forms: [...html.matchAll(/<form\b[^>]*>/gi)].map((match) => match[0]),
      fileInputs: [...html.matchAll(/<input\b[^>]*type=["']file["'][^>]*>/gi)]
        .map((match) => match[0]),
      endpointHints: [...new Set(
        [...html.matchAll(/\/spse\/dokumen\/[^"'\\\s<]+/gi)]
          .map((match) => match[0])
      )],
      uploadHints: [...new Set(
        [...html.matchAll(/.{0,160}(?:submit|signedurl|fileupload).{0,260}/gi)]
          .map((match) => match[0].replace(/\s+/g, ' ').trim())
      )].slice(0, 30),
    };
  }

  const outputPath = testInfo.outputPath('tender-form-diagnostic.json');
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify({
    selectedRup,
    ...diagnostic,
    documentPages,
  }, null, 2));
  await testInfo.attach('tender-form-diagnostic', {
    path: outputPath,
    contentType: 'application/json',
  });

  expect(diagnostic.url).toMatch(/\/spse\/paket\//);
});
