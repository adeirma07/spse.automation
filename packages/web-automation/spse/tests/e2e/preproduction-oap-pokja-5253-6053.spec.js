/* eslint-disable no-console */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { createNonTenderTestData } from '../../fixtures/data/non-tender.data.js';

test.use({
  video: 'off',
  trace: 'off',
  screenshot: 'off'
});

test('Teruskan paket OAP di atas ambang ke Pokja Pemilihan KemenPU', { tag: ['@QA-T1', '@e2e'] }, async ({
  ukpbjLoginPage, userUKPBJ, ukpbjApprovalPage, spseBaseUrl, page,
}) => {
  const root = process.env.SPSE_OAP_PREPROD_EVIDENCE;
  test.skip(!root, 'Opt-in pengujian PreProd.');
  expect(new URL(spseBaseUrl).hostname).toBe('pengadaan-preproduction.eproc.dev');
  test.setTimeout(420_000);
  const pokja = { name: 'Pokja Pemilihan PELAKSANAAN PRASARANA STRATEGIS RIAU KemenPU' };
  const documentPath = createNonTenderTestData().documents.notaDinasPpk;
  const types = (process.env.SPSE_OAP_POKJA_TYPES || 'barang,konstruksi,jasa-lainnya,konsultansi').split(',');
  await ukpbjLoginPage.login(userUKPBJ.username, userUKPBJ.password, spseBaseUrl);
  const blocked = [];
  for (const type of types) {
    const dir = path.join(root, `${type}-ukpbj-di-atas`);
    const resultFile = path.join(dir, 'pokja-result.json');
    const result = {
      type,
      pokja: pokja.name,
      phase: 'pemberitahuan dari PPK'
    };
    if (fs.existsSync(resultFile) && JSON.parse(fs.readFileSync(resultFile)).outcome === 'PASS') continue;
    try {
      const ppk = JSON.parse(fs.readFileSync(path.join(dir, 'result.json')));
      expect(ppk.outcome).toBe('PASS');
      const packageName = ppk.packageName || `[QA][SPSE-5253/6053][OAP][${type}-ukpbj-di-atas] 2026-11-11`;
      const manifest = {
        packageId: ppk.packageId,
        packageName
      };
      result.packageId = ppk.packageId;
      result.phase = 'buka paket sebagai Kepala UKPBJ';
      await page.goto(new URL('/spse/home', spseBaseUrl).href, { waitUntil: 'domcontentloaded' });
      await ukpbjApprovalPage.openPackage(manifest);
      result.phase = 'reviu kelengkapan';
      await ukpbjApprovalPage.reviewAndMarkComplete();
      result.phase = 'pilih Pokja dan unggah nota dinas';
      await ukpbjApprovalPage.selectPokjaAndUpload({
        pokja,
        documentPath
      });
      result.phase = 'kirim dan verifikasi pemberitahuan Pokja';
      await ukpbjApprovalPage.sendNotificationAndSave();
      result.verification = await ukpbjApprovalPage.verifyForwardedPackage({
        manifest,
        pokja,
        documentPath
      });
      await ukpbjApprovalPage.getActivePage().screenshot({ path: path.join(dir, '04-pokja.png') });
      result.outcome = 'PASS';
    } catch (error) {
      result.outcome = 'BLOCKED';
      result.error = error.message;
      blocked.push(type);
      await ukpbjApprovalPage.getActivePage().screenshot({ path: path.join(dir, 'pokja-blocked.png') }).catch(() => {});
    }
    fs.writeFileSync(resultFile, JSON.stringify(result, null, 2));
    console.log(type, result.outcome, result.phase);
  }
  expect(blocked).toEqual([]);
});
