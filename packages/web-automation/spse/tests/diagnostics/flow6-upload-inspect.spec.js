import fs from 'fs';
import { test, expect } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { ProviderOfferPage } from '../../pom/paket/provider-offer.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow6Data } from '../../fixtures/data/flow6.data.js';
import {
  activatePackageStageSession,
} from '../../utils/package-stage-session.js';

async function activateFlow6Session(activePage, manifest) {
  await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(activePage),
    sessionNumber: flow6Data.sessionNumber,
    packageId: manifest.procurementPackageId,
    stageName: flow6Data.stageName,
    timeOverride: flow6Data.offerTime,
  });
}

test('inspeksi widget upload kualifikasi Flow 6', async ({ page }, testInfo) => {
  test.setTimeout(300000);
  const manifest = JSON.parse(fs.readFileSync(
    process.env.SPSE_PACKAGE_MANIFEST,
    'utf8'
  ));
  expect(manifest.status).toBe('FLOW5_EXPLANATION_COMPLETED');

  const login = new ProviderLoginPage(page);
  const activePage = await login.login({
    username: process.env.SPSE_PROVIDER_USERNAME,
    password: process.env.SPSE_PROVIDER_PASSWORD,
  }, env.SPSE_PLATFORM.BASE_URL);
  await activateFlow6Session(activePage, manifest);
  const packages = new ProviderPackagePage(activePage);
  await packages.openAcceptedNonTenderPackageFromHome(manifest);
  const offer = new ProviderOfferPage(activePage);
  await offer.openQualificationFromPackage();
  await activePage.locator('a[href="#lainnya"]').click();

  const input = activePage.locator('#lainnya #fileupload');
  await input.waitFor({
    state: 'attached',
    timeout: 30000
  });
  const rawHtml = await activePage.request.get(activePage.url())
    .then((response) => response.text());
  const browserData = await input.evaluate((element) => {
    const jquery = window.jQuery;
    const data = jquery ? jquery(element).data() : {};
    const events = jquery?._data ? jquery._data(element, 'events') : {};
    return {
      outerHTML: element.outerHTML,
      parentHTML: element.parentElement?.parentElement?.outerHTML || '',
      formHTML: element.closest('form')?.outerHTML || '',
      dataKeys: Object.keys(data || {}),
      pluginOptions: data?.blueimpFileupload?.options || null,
      eventTypes: Object.keys(events || {}),
      eventHandlers: Object.fromEntries(Object.entries(events || {}).map(
        ([eventName, handlers]) => [eventName, handlers.map((handler) => ({
          namespace: handler.namespace,
          selector: handler.selector,
          source: String(handler.handler || '').slice(0, 2000),
        }))]
      )),
      jqueryAvailable: Boolean(jquery),
      pluginAvailable: Boolean(jquery?.fn?.fileupload),
    };
  });
  const inlineScripts = (await activePage.locator('script').allTextContents())
    .filter((content) => /fileupload|signedurl|uploadflow|uploadcheckstatus/i.test(
      content
    ));
  const rawSnippets = Array.from(rawHtml.matchAll(
    /.{0,2500}(?:fileupload|signedurl|uploadflow|uploadcheckstatus).{0,5000}/gis
  )).map((match) => match[0]);
  const controls = await activePage.locator(
    '#lainnya a, #lainnya button, #lainnya input, #lainnya form'
  ).evaluateAll((nodes) => nodes.map((node) => ({
    tag: node.tagName,
    text: (node.innerText || node.value || '').replace(/\s+/g, ' ').trim(),
    id: node.id,
    name: node.getAttribute('name'),
    type: node.getAttribute('type'),
    href: node.getAttribute('href'),
    action: node.getAttribute('action'),
    data: { ...node.dataset },
    outerHTML: node.outerHTML.slice(0, 5000),
  })));
  const diagnostic = {
    url: activePage.url(),
    browserData,
    controls,
    inlineScripts,
    rawSnippets,
  };
  const outputPath = testInfo.outputPath('flow6-upload-widget.json');
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(diagnostic, null, 2));
  await testInfo.attach('flow6-upload-widget', {
    path: outputPath,
    contentType: 'application/json',
  });
});

test('inspeksi widget upload teknis Flow 6', async ({ page }, testInfo) => {
  test.setTimeout(300000);
  const manifest = JSON.parse(fs.readFileSync(
    process.env.SPSE_PACKAGE_MANIFEST,
    'utf8'
  ));
  expect([
    'FLOW6_OFFER_LETTER_SENT',
    'FLOW6_TECHNICAL_SENT',
  ]).toContain(manifest.status);

  const login = new ProviderLoginPage(page);
  const activePage = await login.login({
    username: process.env.SPSE_PROVIDER_USERNAME,
    password: process.env.SPSE_PROVIDER_PASSWORD,
  }, env.SPSE_PLATFORM.BASE_URL);
  await activateFlow6Session(activePage, manifest);
  await activePage.goto(new URL(
    `/spse/dokumennontender/${manifest.procurementPackageId}/viewkirimpenawaranteknis`,
    activePage.url()
  ).href, { waitUntil: 'domcontentloaded', });
  const fileInputs = activePage.locator('input[type="file"]');
  await fileInputs.first().waitFor({
    state: 'attached',
    timeout: 30000
  });
  const rawHtml = await activePage.request.get(activePage.url())
    .then((response) => response.text());
  const browserData = await fileInputs.evaluateAll((elements) => elements.map(
    (element) => {
      const jquery = window.jQuery;
      const data = jquery ? jquery(element).data() : {};
      const events = jquery?._data ? jquery._data(element, 'events') : {};
      return {
        outerHTML: element.outerHTML,
        parentHTML: element.parentElement?.parentElement?.outerHTML || '',
        dataKeys: Object.keys(data || {}),
        pluginOptions: data?.blueimpFileupload?.options || null,
        eventTypes: Object.keys(events || {}),
      };
    }
  ));
  const inlineScripts = (await activePage.locator('script').allTextContents())
    .filter((content) => /fileupload|signedurl|uploadflow|uploadcheckstatus/i.test(
      content
    ));
  const rawSnippets = Array.from(rawHtml.matchAll(
    /.{0,2500}(?:fileupload|signedurl|uploadflow|uploadcheckstatus).{0,6000}/gis
  )).map((match) => match[0]);
  const outputPath = testInfo.outputPath('flow6-technical-widget.json');
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify({
    url: activePage.url(),
    browserData,
    inlineScripts,
    rawSnippets,
  }, null, 2));
  await testInfo.attach('flow6-technical-widget', {
    path: outputPath,
    contentType: 'application/json',
  });
});

test('inspeksi form harga dan TKDN Flow 6', async ({ page }, testInfo) => {
  test.setTimeout(300000);
  const manifest = JSON.parse(fs.readFileSync(
    process.env.SPSE_PACKAGE_MANIFEST,
    'utf8'
  ));
  expect([
    'FLOW6_TECHNICAL_SENT',
    'FLOW6_PRICE_SAVED',
    'FLOW6_COMPLETED',
  ]).toContain(manifest.status);

  const login = new ProviderLoginPage(page);
  const activePage = await login.login({
    username: process.env.SPSE_PROVIDER_USERNAME,
    password: process.env.SPSE_PROVIDER_PASSWORD,
  }, env.SPSE_PLATFORM.BASE_URL);
  await activateFlow6Session(activePage, manifest);
  await activePage.goto(new URL(
    `/spse/dokumennontender/${manifest.procurementPackageId}/viewkirimpenawaranpeserta`,
    activePage.url()
  ).href, { waitUntil: 'domcontentloaded', });
  await activePage.locator('#simpan').waitFor({
    state: 'visible',
    timeout: 30000
  });

  const rawHtml = await activePage.request.get(activePage.url())
    .then((response) => response.text());
  const controls = await activePage.locator(
    '#main input, #main textarea, #main select, #main button, #main a, '
      + '#main table, #main tr, #main td, #main form'
  ).evaluateAll((nodes) => nodes.map((node) => ({
    tag: node.tagName,
    text: (node.innerText || node.value || '').replace(/\s+/g, ' ').trim(),
    id: node.id,
    name: node.getAttribute('name'),
    type: node.getAttribute('type'),
    href: node.getAttribute('href'),
    action: node.getAttribute('action'),
    className: node.className,
    contentEditable: node.getAttribute('contenteditable'),
    outerHTML: node.outerHTML.slice(0, 12000),
  })));
  const inlineScripts = (await activePage.locator('script').allTextContents())
    .filter((content) => (
      /simpan|harga|pajak|tkdn|pdn|handsontable|rincian|upload/i.test(content)
    ));
  const rawSnippets = Array.from(rawHtml.matchAll(
    /.{0,3000}(?:simpan|inputPdnSingle|nilai_hps_paket|handsontable|rincian_upload|uploadHPS).{0,9000}/gis
  )).map((match) => match[0]);
  const browserState = await activePage.evaluate(() => ({
    jqueryAvailable: Boolean(window.jQuery),
    handsontableAvailable: Boolean(window.Handsontable),
    globalKeys: Object.keys(window).filter((key) => (
      /hot|harga|rincian|penawaran|tkdn|pdn/i.test(key)
    )),
  }));
  const diagnostic = {
    url: activePage.url(),
    controls,
    inlineScripts,
    rawSnippets,
    browserState,
  };
  const outputPath = testInfo.outputPath('flow6-price-form.json');
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(diagnostic, null, 2));
  await testInfo.attach('flow6-price-form', {
    path: outputPath,
    contentType: 'application/json',
  });
});
