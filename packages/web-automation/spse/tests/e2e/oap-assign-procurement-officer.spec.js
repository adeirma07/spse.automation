import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { OapPpAssignmentPage } from '../../pom/new-ui/oap-pp-assignment.page.js';
import { writePackageManifest } from '../../utils/package-manifest.js';

test('OAP Penunjukan Langsung: PPK menugaskan PP sesuai instansi dan satker', { tag: ['@QA-T1', '@e2e'] }, async ({
  loginPage, userPPK, spseBaseUrl, healthGoodsDirectAppointmentData: data
}) => {
  test.skip(process.env.SPSE_OAP_PP_ASSIGN !== 'true', 'Opt-in penugasan OAP ke PP.');
  test.setTimeout(300000);
  const dir = process.env.SPSE_OAP_PP_RUN_DIR;
  const draft = JSON.parse(fs.readFileSync(path.join(dir, 'draft-checkpoint.json')));
  expect(draft.rupId).toBe(data.selection.rupId);
  expect(draft.hps).toBe(Number(process.env.SPSE_HPS_VALUE));
  const page = await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: data.selection.loginOrganization,
    workUnit: data.selection.loginWorkUnit
  });
  await page.goto(new URL(`/spse/paketnontender/${draft.packageId}/edit?step=2`, spseBaseUrl).href, { waitUntil: 'domcontentloaded' });
  await expect.poll(async () => {
    const checkbox = page.getByRole('checkbox', { name: /Afirmasi OAP/i });
    if (await checkbox.isVisible()) return checkbox.isChecked();
    const text = await page.getByRole('region', {
      name: 'Dokumen Persiapan Pengadaan',
      exact: true
    }).innerText();
    return /Afirmasi OAP\s+Ya, khusus Pelaku Usaha OAP/.test(text);
  }).toBe(true);
  await page.goto(new URL(`/spse/paketnontender/${draft.packageId}/edit?step=3`, spseBaseUrl).href, { waitUntil: 'domcontentloaded' });
  const result = await new OapPpAssignmentPage(page).assignProcurementOfficer({
    name: process.env.SPSE_PP_DISPLAY_NAME,
    organization: process.env.SPSE_PP_ORGANIZATION,
    workUnit: process.env.SPSE_PP_WORK_UNIT,
    document: data.documents.notaDinasPpk,
  });
  expect(result.packageId).toBe(draft.packageId);
  const manifest = {
    ...draft,
    ...result,
    runId: draft.packageId,
    flowName: 'OAP Penunjukan Langsung - jalur Pejabat Pengadaan',
    packageType: 'Non-Tender',
    metodePemilihan: 'Penunjukan Langsung',
    jenisPengadaan: data.selection.jenisPengadaanLabel,
    satker: data.selection.satkerQuery,
    rupPagu: Number(process.env.SPSE_RUP_EXACT_PAGU),
    rupName: data.selection.rupName,
    isOap: true,
    providerPlan: {
      displayName: process.env.SPSE_PROVIDER_DISPLAY_NAME,
      selected: false
    },
  };
  writePackageManifest(manifest, process.env.SPSE_OUTPUT_PACKAGE_MANIFEST);
  fs.writeFileSync(path.join(dir, 'pp-assignment-result.json'), JSON.stringify(result, null, 2));
  await page.screenshot({
    path: path.join(dir, 'pp-assignment-verified.png'),
    fullPage: true
  });
});
