import fs from 'fs';
import path from 'path';
import { test } from '@playwright/test';
import { env } from '../../../../common-module/config/index.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('inspect post-flow6 package surface for stages 4-9', async ({ browser }) => {
  test.setTimeout(300000);
  const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    const usePpk = process.env.SPSE_INSPECT_ROLE === 'ppk';
    const pokjaIndex = Number(process.env.SPSE_INSPECT_POKJA_INDEX || 1);
    const login = usePpk ? new LoginPage(page) : new PokjaLoginPage(page);
    const username = usePpk
      ? (process.env.SPSE_PPK_PP_USERNAME || process.env.SPSE_PPK_USERNAME)
      : process.env[`SPSE_POKJA_${pokjaIndex}_USERNAME`];
    const password = usePpk
      ? (process.env.SPSE_PPK_PP_PASSWORD || process.env.SPSE_PPK_PASSWORD)
      : process.env[`SPSE_POKJA_${pokjaIndex}_PASSWORD`];
    const activePage = usePpk
      ? await login.login(username, password, env.SPSE_PLATFORM.BASE_URL)
      : await login.login({ username, password }, env.SPSE_PLATFORM.BASE_URL);
    const sessionPage = new TrainingSessionPage(activePage);
    await sessionPage.activateAndSetTime(
      Number(process.env.SPSE_INSPECT_SESSION || 25),
      process.env.SPSE_INSPECT_TIME || '26-08-2026 10:00'
    );
    if (!usePpk && process.env.SPSE_INSPECT_DIRECT !== 'true') {
      const packagePage = new PokjaApprovalPage(activePage);
      await packagePage.openAssignedPackage(manifest);
    }
    const inspectedProcurementId = process.env.SPSE_INSPECT_PROCUREMENT_ID
      || manifest.procurementPackageId;
    await activePage.goto(new URL(
      `/spse/nontender/${inspectedProcurementId}`,
      activePage.url()
    ).href, { waitUntil: 'domcontentloaded' });

    const routeUrls = [
      new URL('/spse/home', activePage.url()).href,
      new URL('/spse/beranda/nontender', activePage.url()).href,
      new URL('/spse/paket', activePage.url()).href,
      activePage.url(),
      new URL(`/spse/nontender/${inspectedProcurementId}/pengumumanpl`, activePage.url()).href,
      new URL(`/spse/nontender/${inspectedProcurementId}/jadwal`, activePage.url()).href,
      new URL(`/spse/penjelasan-nontender/${inspectedProcurementId}/pengadaan`, activePage.url()).href,
      new URL(`/spse/pesertanontender/${inspectedProcurementId}/penawaran`, activePage.url()).href,
      new URL(`/spse/evaluasinontender/${inspectedProcurementId}`, activePage.url()).href,
      new URL(`/spse/evaluasinontender/${inspectedProcurementId}/pemenang`, activePage.url()).href,
      new URL(`/spse/evaluasinontender/${inspectedProcurementId}/pemenangberkontrak`, activePage.url()).href,
      new URL(`/spse/evaluasinontender/${inspectedProcurementId}/negosiasi`, activePage.url()).href,
      new URL(`/spse/evaluasinontender/${inspectedProcurementId}/penetapan`, activePage.url()).href,
      new URL(`/spse/evaluasinontender/${inspectedProcurementId}/persetujuan`, activePage.url()).href,
      new URL(`/spse/beritacaranontender/${inspectedProcurementId}/formba?jenis=UPLOAD_BA_HASIL_LELANG&aksi=upload`, activePage.url()).href,
      new URL(`/spse/sppbj-pl/listsppbjpl?plId=${inspectedProcurementId}`, activePage.url()).href,
      new URL(`/spse/sppbj-pl/sppbjppkpl?plId=${inspectedProcurementId}`, activePage.url()).href,
      new URL(`/spse/jadwalnontender/${inspectedProcurementId}/list`, activePage.url()).href,
    ];
    const routes = [];
    for (const routeUrl of routeUrls) {
      await activePage.goto(routeUrl, { waitUntil: 'domcontentloaded' });
      const bodyText = ((await activePage.locator('body').innerText()) || '')
        .replace(/\s+/g, ' ').trim();
      const links = await activePage.locator('a:visible').evaluateAll((elements) => elements.map((element) => ({
        text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
        href: element.getAttribute('href'),
      })).filter(({ text, href }) => text || href));
      const buttons = await activePage.locator('button:visible').evaluateAll((elements) => elements.map((element) => ({
        text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
        id: element.id || null,
        name: element.getAttribute('name'),
        type: element.getAttribute('type'),
      })).filter(({ text, id }) => text || id));
      const inputs = await activePage.locator('input:visible, select:visible, textarea:visible').evaluateAll((elements) => elements.map((element) => ({
        tag: element.tagName,
        id: element.id || null,
        name: element.getAttribute('name'),
        type: element.getAttribute('type'),
        placeholder: element.getAttribute('placeholder'),
        value: 'value' in element ? element.value : null,
      })));
      const routeName = new URL(routeUrl).pathname.replaceAll('/', '_') || 'home';
      await activePage.screenshot({ path: `/tmp/flow7-9-${routeName}.png`, fullPage: true });
      if (new URL(routeUrl).pathname === `/spse/nontender/${inspectedProcurementId}`) {
        fs.writeFileSync('/tmp/flow7-9-package-main.html', await activePage.content());
      }
      if (new URL(routeUrl).pathname.includes('/penetapan')) {
        fs.writeFileSync('/tmp/flow7-9-penetapan.html', await activePage.content());
      }
      if (new URL(routeUrl).pathname.includes('/sppbjppkpl')) {
        fs.writeFileSync('/tmp/flow7-9-sppbj.html', await activePage.content());
      }
      if (new URL(routeUrl).pathname.includes('/evaluasinontender/')) {
        fs.writeFileSync('/tmp/flow7-9-evaluation.html', await activePage.content());
      }
      if (new URL(routeUrl).pathname.includes('/penjelasan-nontender/')) {
        fs.writeFileSync('/tmp/flow7-9-penjelasan.html', await activePage.content());
      }
      routes.push({ url: activePage.url(), bodyText, links, buttons, inputs });
    }
    const evaluationRoute = routes.find(({ url }) => /evaluasinontender/.test(url));
    const participantHref = evaluationRoute?.links.find(({ text }) => text === 'ANGSAE BARU')?.href;
    if (participantHref) {
      const participantBase = new URL(participantHref, activePage.url()).href.split('#')[0];
      const participantId = participantBase.match(/evaluasinontender\/([^/]+)\/detail$/)?.[1];
      if (participantId) {
        const negotiationUrl = new URL(
          `/spse/evaluasinontender/${participantId}/negosiasi`,
          activePage.url()
        ).href;
        await activePage.goto(negotiationUrl, { waitUntil: 'domcontentloaded' });
        const negotiationBody = ((await activePage.locator('body').innerText()) || '')
          .replace(/\s+/g, ' ').trim();
        const negotiationLinks = await activePage.locator('a:visible').evaluateAll((elements) => elements.map((element) => ({
          text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
          href: element.getAttribute('href'),
        })).filter(({ text, href }) => text || href));
        const negotiationButtons = await activePage.locator('button:visible').evaluateAll((elements) => elements.map((element) => ({
          text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
          id: element.id || null,
          name: element.getAttribute('name'),
          type: element.getAttribute('type'),
        })).filter(({ text, id }) => text || id));
        const negotiationInputs = await activePage.locator('input:visible, select:visible, textarea:visible').evaluateAll((elements) => elements.map((element) => ({
          tag: element.tagName,
          id: element.id || null,
          name: element.getAttribute('name'),
          type: element.getAttribute('type'),
          placeholder: element.getAttribute('placeholder'),
          value: 'value' in element ? element.value : null,
          accept: element.getAttribute('accept'),
        })));
        await activePage.screenshot({ path: '/tmp/flow7-9-negosiasi.png', fullPage: true });
        fs.writeFileSync('/tmp/flow7-9-negosiasi.html', await activePage.content());
        routes.push({ url: activePage.url(), bodyText: negotiationBody, links: negotiationLinks, buttons: negotiationButtons, inputs: negotiationInputs });
        for (const suffix of ['rincian_adminteknis', 'rincian_penawaran']) {
          const offerUrl = new URL(
            `/spse/pesertanontender/${participantId}/${suffix}`,
            activePage.url()
          ).href;
          await activePage.goto(offerUrl, { waitUntil: 'domcontentloaded' });
          fs.writeFileSync(`/tmp/flow7-9-${suffix}.html`, await activePage.content());
        }
        const invitationUrl = new URL(
          `/spse/evaluasinontender/${participantId}/kirimundanganverifikasi`,
          activePage.url()
        ).href;
        await activePage.goto(invitationUrl, { waitUntil: 'domcontentloaded' });
        fs.writeFileSync('/tmp/flow7-9-invitation.html', await activePage.content());
      }
      for (const suffix of ['detail#kualifikasi', 'verifikasivms', 'konfirmasivms']) {
        const routeUrl = suffix.startsWith('detail')
          ? `${participantBase.replace(/detail$/, '')}${suffix}`
          : new URL(suffix, participantBase).href;
        await activePage.goto(routeUrl, { waitUntil: 'domcontentloaded' });
        const bodyText = ((await activePage.locator('body').innerText()) || '')
          .replace(/\s+/g, ' ').trim();
        const links = await activePage.locator('a:visible').evaluateAll((elements) => elements.map((element) => ({
          text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
          href: element.getAttribute('href'),
        })).filter(({ text, href }) => text || href));
        const buttons = await activePage.locator('button:visible').evaluateAll((elements) => elements.map((element) => ({
          text: (element.textContent || '').replace(/\s+/g, ' ').trim(),
          id: element.id || null,
          name: element.getAttribute('name'),
          type: element.getAttribute('type'),
        })).filter(({ text, id }) => text || id));
        const inputs = await activePage.locator('input:visible, select:visible, textarea:visible').evaluateAll((elements) => elements.map((element) => ({
          tag: element.tagName,
          id: element.id || null,
          name: element.getAttribute('name'),
          type: element.getAttribute('type'),
          placeholder: element.getAttribute('placeholder'),
          value: 'value' in element ? element.value : null,
        })));
        if (suffix.startsWith('detail')) {
          fs.writeFileSync('/tmp/flow7-9-detail.html', await activePage.content());
          for (const tab of ['#pembuktian', '#administrasi', '#teknis', '#harga']) {
            const tabLink = activePage.locator(`a[href="${tab}"]`).first();
            if (await tabLink.isVisible().catch(() => false)) {
              await tabLink.click();
              await activePage.waitForTimeout(500);
              fs.writeFileSync(`/tmp/flow7-9-detail-${tab.slice(1)}.html`, await activePage.content());
            }
          }
        }
        if (suffix.startsWith('konfirmasi')) {
          fs.writeFileSync('/tmp/flow7-9-konfirmasi.html', await activePage.content());
        }
        routes.push({ url: activePage.url(), bodyText, links, buttons, inputs });
      }
    }
    fs.writeFileSync('/tmp/flow7-9-inspect.json', JSON.stringify({
      packageId: manifest.packageId,
      procurementPackageId: manifest.procurementPackageId,
      status: manifest.status,
      routes,
    }, null, 2));
  } finally {
    await context.close();
  }
});
