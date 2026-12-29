import fs from 'node:fs';
import { createTenderWorkflowData } from '../../fixtures/data/tender-workflow.data.js';
import { test } from '@playwright/test';
import { loginTenderActor, loginTenderAtHost } from '../../tender/session.js';

for (const actor of (process.env.SPSE_TENDER_INSPECT_ACTORS || 'ppk').split(',')) {
  test(`Inspect Tender stg-2 ${actor} tanpa mutasi paket`, { tag: ['@QA-T2', '@e2e'] }, async ({ browser }, testInfo) => {
    test.setTimeout(300000);
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      storageState: {
        cookies: [],
        origins: []
      }
    });
    context.setDefaultTimeout(30000);
    context.setDefaultNavigationTimeout(60000);
    context.on('page', tab => tab.on('framenavigated', frame => {
      if (frame === tab.mainFrame() && /^https?:/.test(frame.url())) {
        const url = new URL(frame.url());
        process.stdout.write(`Navigation: ${url.origin}${url.pathname}\n`);
      }
    }));
    try {
      let page = await loginTenderActor(await context.newPage(), actor);
      if (process.env.SPSE_TENDER_INSPECT_PACKAGE_ORIGIN === 'true') {
        const state = JSON.parse(fs.readFileSync(createTenderWorkflowData().manifestFile, 'utf8'));
        if (new URL(state.baseUrl).origin !== 'https://pengadaan.eproc.dev') throw new Error('Host paket tidak sesuai fallback yang diizinkan.');
        page = await loginTenderAtHost(page, actor, new URL('/spse/login', state.baseUrl).href);
      }
      const menu = page.getByRole('link', {
        name: 'DAFTAR PAKET',
        exact: true
      });
      if (await menu.isVisible()) await menu.click();
      const tender = page.getByRole('link', {
        name: 'Tender',
        exact: true
      });
      if (await tender.isVisible()) await tender.click();
      if (actor === 'ppk' && process.env.SPSE_TENDER_INSPECT_RUP === 'true') {
        const response = await page.goto('https://pengadaan-stg-2.eproc.dev/spse/rencana');
        process.stdout.write(`RUP HTTP: ${response?.status()}\n`);
      }
      if (process.env.SPSE_TENDER_INSPECT_PACKAGE === 'true') {
        const state = JSON.parse(fs.readFileSync(createTenderWorkflowData().manifestFile, 'utf8'));
        if (!state.packageId) throw new Error('Manifest belum memiliki ID paket.');
        const response = await page.goto(new URL(`/spse/paket/${state.packageId}/edit`, page.url()).href);
        process.stdout.write(`Package HTTP: ${response?.status()}\n`);
      }
      if (process.env.SPSE_TENDER_INSPECT_POKJA_PACKAGE === 'true') {
        const scenario = createTenderWorkflowData();
        const state = JSON.parse(fs.readFileSync(scenario.manifestFile, 'utf8'));
        page.on('response', async response => {
          if (new URL(response.url()).pathname.startsWith('/spse/dt/')) {
            const payload = await response.json().catch(() => null);
            process.stdout.write(`TABLE ${response.status()} ${new URL(response.url()).pathname} ${JSON.stringify(payload?.data?.filter(row => row.includes(state.packageId)) || [])}\n`);
          }
        });
        const teamSelect = page.locator('select[name="panitiaId"]');
        const selectedTeam = (await teamSelect.locator('option:checked').textContent())?.trim();
        if (selectedTeam !== scenario.pokjaTeam) {
          // The legacy page sometimes applies the team with an XHR and stays on
          // the same URL; requiring a navigation response made this read-only
          // diagnostic fail even though the select changed successfully.
          const urlChange = page.waitForURL(url => new URL(url).pathname === '/spse/paket', { timeout: 30000 }).catch(() => null);
          const tableRefresh = (async () => {
            try {
              return await page.waitForResponse(response => {
                const pathname = new URL(response.url()).pathname;
                return pathname === '/spse/paket' || pathname.startsWith('/spse/dt/');
              }, { timeout: 30000 });
            } catch {
              return null;
            }
          })();
          await teamSelect.selectOption({ label: scenario.pokjaTeam }, { force: true });
          await Promise.race([urlChange, tableRefresh]);
          await page.waitForLoadState('domcontentloaded').catch(() => {});
          process.stdout.write(`Pokja team selected: ${(await teamSelect.locator('option:checked').textContent())?.trim()}\n`);
        }
        const search = page.getByRole('searchbox');
        await search.waitFor({
          state: 'visible',
          timeout: 30000
        });
        await search.fill(state.packageName);
        await search.press('Enter');
        const row = page.getByRole('row').filter({ hasText: state.packageName });
        try {
          await row.waitFor({
            state: 'visible',
            timeout: 30000
          });
        } catch (error) {
          process.stdout.write(`MISSING PACKAGE: ${await page.locator('body').innerText()}\n`);
          throw error;
        }
        process.stdout.write(`Pokja package row: ${await row.innerText()}\n`);
        const link = row.getByRole('link', { name: /Buat Tender/, });
        const href = await link.getAttribute('href');
        if (!href.includes(state.tenderId) && !href.includes(state.packageId)) throw new Error('ID tautan Pokja berbeda dari manifest.');
        await page.goto(new URL(href, page.url()).href);
        await page.waitForLoadState('domcontentloaded');
      }
      const snapshot = await page.evaluate(() => ({
        url: location.origin + location.pathname,
        text: document.body.innerText,
        reviewMarkup: [...document.querySelectorAll('tr')].filter(e => /Berita Acara Hasil Reviu/.test(e.textContent || '')).map(e => e.outerHTML),
        reviewControls: [...document.querySelectorAll('a,button,[onclick],[data-url]')]
          .filter(e => /reviu/i.test(e.textContent || ''))
          .map(e => ({
            tag: e.tagName,
            text: e.textContent.trim(),
            attributes: Object.fromEntries([...e.attributes].filter(a => /^(id|href|onclick|data-)/.test(a.name)).map(a => [a.name, a.value]))
          })),
        links: [...document.querySelectorAll('a')].map(a => ({
          text: a.innerText,
          href: a.getAttribute('href')
        })),
        inputs: [...document.querySelectorAll('input:not([type=password]),select,button')].map(e => ({
          tag: e.tagName,
          id: e.id,
          name: e.name,
          text: e.innerText
        })),
      }));
      fs.writeFileSync(testInfo.outputPath('tender-ui.json'), JSON.stringify(snapshot, null, 2));
      await testInfo.attach('tender-ui', {
        body: JSON.stringify(snapshot, null, 2),
        contentType: 'application/json'
      });
      process.stdout.write(JSON.stringify(snapshot, null, 2));
      if (process.env.SPSE_TENDER_INSPECT_PREPARATION === 'true') {
        const targets = snapshot.links.filter(link => /masaberlakupenawaran|\/(ldk|checklist|spek|docsskk|uploaduraian|lainnya)$|\/jadwal\//.test(link.href || ''));
        for (const target of targets) {
          const tab = await context.newPage();
          try {
            const response = await tab.goto(new URL(target.href, page.url()).href);
            const detail = await tab.evaluate(() => ({
              text: document.body.innerText,
              controls: [...document.querySelectorAll('input:not([type=hidden]):not([type=password]),select,textarea,button')].map(e => ({
                tag: e.tagName,
                id: e.id,
                name: e.name,
                type: e.type,
                value: e.value,
                text: e.innerText
              })),
              forms: [...document.forms].map(f => ({
                action:f.getAttribute('action'),
                method:f.method
              })),
            }));
            fs.writeFileSync(testInfo.outputPath(`detail-${targets.indexOf(target)}.json`), JSON.stringify({
              href:target.href,
              status:response.status(),
              ...detail
            }, null, 2));
            process.stdout.write(`DETAIL ${target.href} ${JSON.stringify(detail)}\n`);
            if (/\/ldk$/.test(target.href)) {
              const source = tab.locator('#sumber_kualifikasi_0');
              await source.selectOption({ label: 'SBU 2020' });
              const classification = tab.locator('#klasifikasi_0');
              fs.writeFileSync(testInfo.outputPath('ldk-sbu-options.json'), JSON.stringify({
                source: 'SBU 2020',
                classificationMarkup: await classification.evaluate(e => e.closest('tr').outerHTML),
                options: await classification.locator('option').evaluateAll(options => options.map(o => ({
                  value: o.value,
                  text: o.textContent
                }))),
                saved: false,
              }, null, 2));
            }
          } finally { await tab.close(); }
        }
      }

    } finally {
      // Preserve the original navigation/login failure if the browser already
      // disposed this isolated context during shutdown.
      await context.close().catch(() => {
        process.stderr.write('Diagnostic context was already unavailable during cleanup.\n');
      });
    }
  });

}
