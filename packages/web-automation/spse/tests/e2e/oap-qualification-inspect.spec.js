import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test('OAP: verifikasi read-only persyaratan KBLI setelah simpan', { tag: ['@QA-T1', '@e2e'], }, async ({
  page, spseBaseUrl, packageManifest
}) => {
  test.skip(process.env.SPSE_OAP_QUALIFICATION_INSPECT !== 'true', 'Opt-in inspeksi kualifikasi.');
  test.setTimeout(180000);
  const active = await new PokjaLoginPage(page).login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, spseBaseUrl);
  const url = new URL(`/spse/dokumennontender/${packageManifest.manifest.procurementPackageId}/ldk?legacy=true`, spseBaseUrl);
  await active.goto(url.href, { waitUntil: 'domcontentloaded' });
  const source = active.locator('.sumber-klasifikasi-select').first();
  await expect(source).toHaveClass(/select2-hidden-accessible/);
  const evidence = {
    packageId: packageManifest.manifest.procurementPackageId,
    source: await source.inputValue(),
    codes: await active.locator('.klasifikasi-select option:checked').allTextContents(),
    metadata: await active.locator('input[name$=".kualifikasi_code_metadata"]').evaluateAll(es => es.map(e => e.value)),
    inspectedAt: new Date().toISOString(),
    readOnly: true,
  };
  fs.writeFileSync(path.join(path.dirname(packageManifest.manifestPath), 'qualification-readonly.json'), JSON.stringify(evidence, null, 2));
  await captureGuideStep(active, {
    instruction: 'Periksa KBLI tersimpan melalui login baru Pokja tanpa mengubah form',
    action: 'Validasi',
    expected: 'KBLI 71102 yang dikirim sebelumnya terlihat kembali.'
  });
  expect(evidence.codes.join(' ')).toContain('71102');
});
