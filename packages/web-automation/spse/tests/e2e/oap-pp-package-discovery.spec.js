import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { OapPpLoginPage } from '../../pom/auth/oap-pp-login.page.js';
import { loadActorConfig } from '../../config/runtime-config.js';

test('OAP PP: inspeksi paket DKI yang ditugaskan', { tag: ['@QA-T1', '@e2e'] }, async ({ page, spseBaseUrl }) => {
  test.skip(!process.env.SPSE_OAP_PP_RUN_DIR, 'Opt-in OAP PP.');
  test.setTimeout(300000);
  const dir = process.env.SPSE_OAP_PP_RUN_DIR;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json')));
  const active = await new OapPpLoginPage(page).loginActor(loadActorConfig('procurementOfficer'), spseBaseUrl);
  const dest = new URL(`/spse/nontender/${manifest.procurementPackageId}/edit`, spseBaseUrl);
  await active.goto(dest.href, { waitUntil: 'domcontentloaded' });
  await expect(active.locator('main, #main').first()).toContainText(manifest.packageName, { timeout: 30000 });
  await active.waitForTimeout(1500);
  const evidence = {
    url: active.url(),
    body: await active.locator('body').innerText(),
    links: await active.locator('a[href]').evaluateAll(es => es.map(e => ({
      text: e.innerText,
      href: e.getAttribute('href')
    }))),
    buttons: await active.getByRole('button').allTextContents()
  };
  fs.writeFileSync(path.join(dir, 'pp-package-discovery.json'), JSON.stringify(evidence, null, 2));
  await active.screenshot({
    path: path.join(dir, 'pp-package-discovery.png'),
    fullPage: true
  });
});
