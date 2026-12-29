import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test('PPK membuka e-Kontrak tanpa mengisi atau menyimpan data kontrak', { tag: ['@QA-T1', '@e2e'], }, async ({
  page, spseBaseUrl, userPPK, packageManifest
}, testInfo) => {
  test.skip(process.env.SPSE_EKONTRAK_READONLY !== 'true', 'Opt-in pemeriksaan e-Kontrak tanpa perubahan.');
  test.setTimeout(240000);
  const { manifest, manifestPath } = packageManifest;
  expect(manifest.status).toBe('FLOW10_SPPBJ_COMPLETED');
  expect(manifest.flow10SavedVerified).toBe(true);
  expect(manifest.flow10SppbjId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/i);
  const active = await new LoginPage(page).login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT
  });
  const mutations = [];
  const readRequests = [];
  const telemetryRequests = [];
  const watch = request => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return;
    const pathname = new URL(request.url()).pathname;
    const entry = {
      method: request.method(),
      path: pathname
    };
    if (request.method() === 'POST' && pathname === '/cdn-cgi/rum') {
      telemetryRequests.push(entry);
      return;
    }
    if (request.method() === 'POST' && pathname === '/spse/dt/ppk-sppbjpl') {
      readRequests.push(entry);
      return;
    }
    if (request.method() === 'POST' && pathname === '/graphql') {
      const payload = request.postDataJSON();
      if (typeof payload?.query === 'string' && /^\s*query\b/.test(payload.query)
        && !/\bmutation\s*(?:[A-Za-z_({])/.test(payload.query)) {
        readRequests.push({
          ...entry,
          operationName: payload.operationName || null
        });
        return;
      }
    }
    mutations.push(entry);
  };
  active.on('request', watch);
  const url = new URL(`/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`, spseBaseUrl).href;
  const verifyRow = async () => {
    const link = active.getByRole('link', {
      name: manifest.flow10SppbjNumber,
      exact: true
    });
    await expect(link).toBeVisible({ timeout: 30000 });
    const row = link.locator('xpath=ancestor::tr[1]');
    await expect(row).toContainText(manifest.flow7Provider);
    return (await row.innerText()).replace(/\s+/g, ' ').trim();
  };
  await active.goto(url, { waitUntil: 'domcontentloaded' });
  const beforeReload = await verifyRow();
  await active.reload({ waitUntil: 'domcontentloaded' });
  const afterReload = await verifyRow();
  expect(afterReload).toBe(beforeReload);
  await captureGuideStep(active, {
    instruction: 'Periksa paket dan SPPBJ pada daftar e-Kontrak tanpa mengisi data kontrak',
    action: 'Verifikasi',
    expected: 'SPPBJ tampil setelah reload. Tidak ada pengisian kontrak atau pembayaran.'
  });
  active.off('request', watch);
  expect(mutations, 'Pembukaan e-Kontrak harus hanya membaca data').toEqual([]);
  const dir = path.dirname(manifestPath);
  const screenshot = path.join(dir, 'ekontrak-readonly.png');
  await active.screenshot({
    path: screenshot,
    fullPage: true
  });
  const evidence = {
    packageName: manifest.packageName,
    procurementPackageId: manifest.procurementPackageId,
    sppbjId: manifest.flow10SppbjId,
    url: active.url(),
    beforeReload,
    afterReload,
    persistedAfterReload: true,
    contractDataEntered: false,
    paymentPerformed: false,
    mutationRequests: mutations,
    readRequests,
    telemetryRequests,
    verifiedAt: new Date().toISOString()
  };
  const evidencePath = path.join(dir, 'ekontrak-readonly.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
  await testInfo.attach('e-Kontrak tanpa perubahan', {
    path: evidencePath,
    contentType:'application/json'
  });
});
