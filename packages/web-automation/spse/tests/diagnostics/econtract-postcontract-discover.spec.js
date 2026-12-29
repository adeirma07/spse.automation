import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { flow11Data } from '../../fixtures/data/flow11.data.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';

function compact(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

async function visibleSurface(page) {
  return page.locator('a:visible, button:visible, input:visible, select:visible, textarea:visible')
    .evaluateAll((elements) => elements.map((element) => ({
      tag: element.tagName,
      text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
      id: element.id || null,
      name: element.getAttribute('name'),
      type: element.getAttribute('type'),
      value: 'value' in element ? element.value : null,
      href: element.getAttribute('href'),
      action: element.getAttribute('action'),
      onclick: element.getAttribute('onclick'),
      className: element.className || null,
      accept: element.getAttribute('accept'),
    })).filter(({
      text, id, name, value, href, action
    }) => (
      text || id || name || value || href || action
    )));
}

test('discover permukaan e-Kontrak pasca-SPPBJ PPK', { tag: ['@QA-T1'], }, async ({ browser }, testInfo) => {
  test.setTimeout(300000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    const loginPage = new LoginPage(page);
    const activePage = await loginPage.login(
      process.env.SPSE_FLOW10_PPK_USERNAME || process.env.SPSE_PPK_PP_USERNAME,
      process.env.SPSE_FLOW10_PPK_PASSWORD || process.env.SPSE_PPK_PP_PASSWORD,
      env.SPSE_PLATFORM.BASE_URL,
      { organization: flow11Data.ppkOrganization, }
    );

    await activatePackageStageSession({
      sessionPage: new TrainingSessionPage(activePage),
      sessionNumber: flow11Data.sessionNumber,
      packageId: manifest.procurementPackageId,
      stageName: flow11Data.stageName,
    });

    const listUrl = new URL(
      `/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`,
      activePage.url()
    ).href;
    const listResponse = await activePage.goto(listUrl, { waitUntil: 'domcontentloaded', });
    const listText = compact(await activePage.locator('body').innerText());
    const listLinks = await visibleSurface(activePage);
    const sppbjLink = activePage.getByRole('link', { name: /SPPBJ\/PL\// }).first();
    const sppbjHref = await sppbjLink.getAttribute('href');

    let contractHref = null;
    const contractLink = activePage.getByRole('link', { name: /^(?:Kontrak|SPK)$/, }).first();
    if (await contractLink.isVisible({ timeout: 3000 }).catch(() => false)) {
      contractHref = await contractLink.getAttribute('href');
    }
    if (!contractHref && sppbjHref) {
      await activePage.goto(new URL(sppbjHref, activePage.url()).href, { waitUntil: 'domcontentloaded', });
      const inferredContractLink = activePage.locator(
        'a[href*="suratperjanjianppkpl"]'
      ).first();
      contractHref = await inferredContractLink.getAttribute('href');
    }

    const surface = {
      packageId: manifest.procurementPackageId,
      sppbjId: manifest.flow10SppbjId,
      session: flow11Data.sessionNumber,
      list: {
        url: listUrl,
        status: listResponse?.status() || null,
        text: listText,
        controls: listLinks,
        sppbjHref,
      },
      contract: null,
      postContract: {},
      scenarioControls: {
        sskk: [],
        spp: [],
        pembayaran: [],
        statusKontrak: [],
        penilaian: [],
      },
      capturedAt: new Date().toISOString(),
    };

    if (contractHref) {
      const contractUrl = new URL(contractHref, activePage.url()).href;
      const contractResponse = await activePage.goto(contractUrl, { waitUntil: 'domcontentloaded', });
      const controls = await visibleSurface(activePage);
      const bodyText = compact(await activePage.locator('body').innerText());
      const keywords = {
        sskk: /SSKK|Rancangan Kontrak|Dokumen Cetak Kontrak/i,
        spp: /(?:^|\s)SPP(?:\s|$)|Surat Permintaan Pembayaran/i,
        pembayaran: /Pembayaran/i,
        statusKontrak: /Status Kontrak|Pemenang Berkontrak|SIGNED|SELESAI/i,
        penilaian: /Penilaian/i,
      };
      surface.contract = {
        url: contractUrl,
        status: contractResponse?.status() || null,
        bodyText,
        controls,
        forms: await activePage.locator('form').evaluateAll((forms) => forms.map((form) => ({
          id: form.id || null,
          action: form.getAttribute('action'),
          method: form.getAttribute('method'),
          inputs: Array.from(form.querySelectorAll('input, select, textarea, button')).map((element) => ({
            tag: element.tagName,
            id: element.id || null,
            name: element.getAttribute('name'),
            type: element.getAttribute('type'),
            value: 'value' in element ? element.value : null,
            text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
          })),
        }))),
      };
      for (const [key, pattern] of Object.entries(keywords)) {
        surface.scenarioControls[key] = controls.filter(({
          text, id, name, href
        }) => (
          pattern.test([text, id, name, href].filter(Boolean).join(' '))
        ));
      }

      await testInfo.attach('e-kontrak-ppk-screenshot', {
        body: await activePage.screenshot({ fullPage: true, }),
        contentType: 'image/png',
      });

      await activePage.goto(listUrl, { waitUntil: 'domcontentloaded', });
      const postContractLinks = {
        sskk: activePage.getByRole('link', {
          name: 'SSKK/SUSPK',
          exact: true
        }).first(),
        statusKontrak: activePage.locator('#pilihStatus').first(),
        spp: activePage.getByRole('link', {
          name: 'SPP',
          exact: true
        }).first(),
        pembayaran: activePage.getByRole('link', {
          name: 'Pembayaran',
          exact: true
        }).first(),
        penilaian: activePage.getByRole('link', {
          name: 'Penilaian',
          exact: true
        }).first(),
      };
      for (const [key, locator] of Object.entries(postContractLinks)) {
        if (await locator.count() === 0) continue;
        surface.postContract[key] = await locator.evaluate((element) => ({
          text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
          href: element.getAttribute('href'),
          onclick: element.getAttribute('onclick'),
          className: element.className || null,
          outerHTML: element.outerHTML.slice(0, 1200),
        }));
      }

      const sskkHref = surface.postContract.sskk?.href;
      await activePage.goto(listUrl, { waitUntil: 'domcontentloaded' });
      const modalLink = activePage.locator(
        `a[href*="/spse/sskk-pl/pilihcarapembayaran"][href*="${surface.sppbjId}"]`
      ).first();
      if (await modalLink.count()) {
        await modalLink.click();
        await activePage.waitForTimeout(1500);
        surface.postContract.modalProbe = {
          url: activePage.url(),
          bodyText: compact(await activePage.locator('body').innerText()),
          jquery: await activePage.evaluate(() => Boolean(window.jQuery)),
          fileuploadPlugin: await activePage.evaluate(() => Boolean(window.jQuery?.fn?.fileupload)),
          modalCount: await activePage.locator('.modal:visible').count(),
          uploadInputVisible: await activePage.locator('#fileupload').last().isVisible().catch(() => false),
          controls: await visibleSurface(activePage),
        };
        await testInfo.attach('e-kontrak-sskk-modal-screenshot', {
          body: await activePage.screenshot({ fullPage: true, }),
          contentType: 'image/png',
        });
      }
      if (sskkHref && !sskkHref.startsWith('javascript:')) {
        const sskkResponse = await activePage.goto(new URL(sskkHref, listUrl).href, { waitUntil: 'domcontentloaded', });
        surface.postContract.sskkPage = {
          url: activePage.url(),
          status: sskkResponse?.status() || null,
          bodyText: compact(await activePage.locator('body').innerText()),
          controls: await visibleSurface(activePage),
          forms: await activePage.locator('form').evaluateAll((forms) => forms.map((form) => ({
            action: form.getAttribute('action'),
            method: form.getAttribute('method'),
            inputs: Array.from(form.querySelectorAll('input, select, textarea, button')).map((element) => ({
              tag: element.tagName,
              id: element.id || null,
              name: element.getAttribute('name'),
              type: element.getAttribute('type'),
              value: 'value' in element ? element.value : null,
              text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
              options: element.tagName === 'SELECT'
                ? Array.from(element.options).map((option) => ({
                  label: option.textContent?.replace(/\s+/g, ' ').trim(),
                  value: option.value,
                }))
                : undefined,
            })),
          }))),
          tables: await activePage.locator('table').evaluateAll((tables) => tables.map((table) => table.innerText.replace(/\s+/g, ' ').trim())),
          tableHtml: await activePage.locator('table').evaluateAll((tables) => tables.map((table) => table.outerHTML.slice(0, 8000))),
          uploadRuntime: await activePage.evaluate(() => ({
            scripts: Array.from(document.scripts).map((script) => script.src || 'inline').filter(Boolean),
            jquery: Boolean(window.jQuery),
            fileuploadPlugin: Boolean(window.jQuery?.fn?.fileupload),
            fileuploadData: window.jQuery
              ? Object.keys(window.jQuery('#fileupload').data() || {})
              : [],
            inlineScripts: Array.from(document.scripts).filter((script) => !script.src).map((script) => script.textContent || '').join('\n').slice(0, 30000),
          })),
          uploadScript: await activePage.evaluate(async () => {
            const response = await fetch('/spse/public/js/uploadFlow-v5.js');
            return {
              status: response.status,
              text: (await response.text()).slice(0, 20000),
            };
          }),
        };
        await testInfo.attach('e-kontrak-sskk-screenshot', {
          body: await activePage.screenshot({ fullPage: true, }),
          contentType: 'image/png',
        });
      }

      const statusHref = surface.postContract.statusKontrak?.href;
      if (statusHref && !statusHref.startsWith('javascript:')) {
        const statusResponse = await activePage.goto(new URL(statusHref, listUrl).href, { waitUntil: 'domcontentloaded', });
        surface.postContract.statusKontrakPage = {
          url: activePage.url(),
          status: statusResponse?.status() || null,
          bodyText: compact(await activePage.locator('body').innerText()),
          controls: await visibleSurface(activePage),
        };
        await testInfo.attach('e-kontrak-status-kontrak-screenshot', {
          body: await activePage.screenshot({ fullPage: true, }),
          contentType: 'image/png',
        });
      }
    }

    await testInfo.attach('e-kontrak-postcontract-surface', {
      body: JSON.stringify(surface, null, 2),
      contentType: 'application/json',
    });
    expect(surface.list.status).toBeGreaterThanOrEqual(200);
    expect(surface.list.status).toBeLessThan(500);
    expect(surface.contract?.status).toBeGreaterThanOrEqual(200);
    expect(surface.contract?.status).toBeLessThan(500);
  } finally {
    await context.close();
  }
});
