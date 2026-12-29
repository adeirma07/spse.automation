import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { writePackageManifest } from '../../utils/package-manifest.js';
import { validateHpsAgainstPagu } from '../../utils/flow-integrity.js';

test.describe('Flow 1 Dinas Kesehatan Pengadaan Barang Penunjukan Langsung', () => {
  test('PPK membuat paket barang dari RUP di atas Rp10 miliar dengan HPS Rp10 miliar', { tag: ['@QA-T1', '@feature:health-goods', '@e2e'], }, async ({
    spseBaseUrl,
    userPPK,
    healthGoodsDirectAppointmentData: data,
    loginPage,
    nonTenderPage,
    formPaketPage,
  }, testInfo) => {
    test.setTimeout(300000);
    await loginPage.login(
      userPPK.username,
      userPPK.password,
      spseBaseUrl,
      {
        organization: data.selection.loginOrganization,
        workUnit: data.selection.loginWorkUnit
      }
    );
    let selectedRup;
    const existingDraft = process.env.SPSE_EXISTING_DRAFT_ID || process.env.SPSE_OAP_DRAFT_ID;
    if (existingDraft) {
      if (!/^[A-Z0-9]{26}$/.test(existingDraft)) throw new Error('ID draft tidak valid.');
      const page = formPaketPage.getActivePage();
      const url = new URL(`/spse/paketnontender/${existingDraft}/edit?step=1`, spseBaseUrl);
      if (process.env.SPSE_UI_MODE !== 'new') url.searchParams.set('legacy', 'true');
      await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      if (!data.selection.rupId) throw new Error('Resume draft membutuhkan SPSE_RUP_ID eksplisit.');
      await page.getByRole('cell', {
        name: data.selection.rupId,
        exact: true
      }).waitFor({ state: 'visible' });
      const body = await page.locator('body').innerText();
      if (!body.includes(data.selection.rupName)) throw new Error('Nama RUP draft berbeda dari fixture.');
      selectedRup = {
        nama: data.selection.rupName,
        pagu: nonTenderPage.parseLargestRupiah(body),
        metodeLabel: data.selection.metodeLabel,
      };
    } else {
      await nonTenderPage.navigateToBuatPaket(
        userPPK.username,
        userPPK.password,
        {
          baseUrl: spseBaseUrl,
          organization: data.selection.loginOrganization,
          workUnit: data.selection.loginWorkUnit,
        }
      );
      await nonTenderPage.selectSatkerAndMetode(data.selection);
      selectedRup = await nonTenderPage.selectRencanaAndCreatePaket({ ...data.selection, });
    }
    expect(selectedRup.pagu).toBeGreaterThan(data.selection.minimumPagu);

    const expectedHps = data.package.kbkiItems.reduce(
      (total, item) => total + Number(item.harga), 0
    );
    validateHpsAgainstPagu({
      hps: expectedHps,
      pagu: selectedRup.pagu,
      minimumPagu: data.selection.minimumPagu,
    });

    const packageName = process.env.SPSE_PACKAGE_NAME?.trim()
      || data.package.createName(selectedRup);
    await formPaketPage.fillNamaPaket(packageName);
    const hpsEvidence = await formPaketPage.fillRincianHPSAndKBKI(
      data.package.kbkiItems
    );
    if (process.env.SPSE_PACKAGE_OAP === 'true') {
      await formPaketPage.selectOap();
    }
    if (process.env.SPSE_DRAFT_CHECKPOINT) {
      const page = formPaketPage.getActivePage();
      const packageId = new URL(page.url()).pathname.match(/paketnontender\/([^/]+)/)?.[1];
      if (!packageId) throw new Error('Draft checkpoint membutuhkan ID paket dari server.');
      fs.mkdirSync(path.dirname(process.env.SPSE_DRAFT_CHECKPOINT), { recursive: true });
      fs.writeFileSync(process.env.SPSE_DRAFT_CHECKPOINT, JSON.stringify({
        packageId,
        packageName,
        packageUrl: page.url(),
        rupId: data.selection.rupId,
        hps: expectedHps,
        state: 'DRAFT_BEFORE_UPLOAD_VALIDATION',
        createdAt: new Date().toISOString(),
      }, null, 2));
    }
    await formPaketPage.uploadDokumenLampiran(data.documents.preparation);
    const assignToPp = process.env.SPSE_ASSIGN_TO_PP === 'true' || process.env.SPSE_OAP_PP_E2E === 'true';
    const submission = await formPaketPage.selectPejabatAndSubmit(
      data.documents.notaDinasPpk,
      {
        ukpbjOrganization: process.env.SPSE_UKPBJ_ORGANIZATION || 'KOTA CIREBON',
        procurementOfficerName: process.env.SPSE_PP_DISPLAY_NAME,
      }
    );
    expect(submission.assignedRole).toBe(assignToPp ? 'Pejabat Pengadaan' : 'Kepala UKPBJ');
    expect(assignToPp ? submission.assignedOfficer : submission.assignedOrganization).toBe(
      assignToPp
        ? process.env.SPSE_PP_DISPLAY_NAME
        : (process.env.SPSE_UKPBJ_ORGANIZATION || 'KOTA CIREBON'),
    );
    expect(submission.status).toBe(assignToPp ? 'SENT_TO_PROCUREMENT_OFFICER' : 'SENT_TO_UKPBJ');

    validateHpsAgainstPagu({
      hps: expectedHps,
      pagu: selectedRup.pagu,
      minimumPagu: data.selection.minimumPagu,
    });
    expect(hpsEvidence.expectedTotal).toBe(expectedHps);
    expect(hpsEvidence.persistedAfterReload).toBe(true);

    const manifest = {
      runId: submission.packageId,
      packageId: submission.packageId,
      ...(submission.procurementPackageId ? { procurementPackageId: submission.procurementPackageId } : {}),
      packageName,
      packageUrl: submission.packageUrl,
      packageType: 'Non-Tender',
      flowName: assignToPp
        ? `${data.selection.metodeLabel} - jalur Pejabat Pengadaan`
        : `Flow 1 Dinas Kesehatan ${data.selection.jenisPengadaanLabel} ${data.selection.metodeLabel}`,
      metodePemilihan: data.selection.metodeLabel,
      jenisPengadaan: data.selection.jenisPengadaanLabel,
      satker: data.selection.satkerQuery,
      rupId: data.selection.rupId,
      rupName: selectedRup.nama,
      rupMethod: selectedRup.metodeLabel,
      rupPagu: selectedRup.pagu,
      hps: expectedHps,
      requiresKbki: data.package.requiresKbki,
      isOap: process.env.SPSE_PACKAGE_OAP === 'true',
      isArahanPresiden: process.env.SPSE_PACKAGE_AP === 'true',
      flow1HpsEvidence: hpsEvidence,
      assignedRole: submission.assignedRole,
      ...(submission.assignedOfficer ? { assignedOfficer: submission.assignedOfficer } : {}),
      ...(submission.assignedWorkUnit ? { assignedWorkUnit: submission.assignedWorkUnit } : {}),
      assignedOrganization: submission.assignedOrganization,
      status: submission.status,
      createdAt: new Date().toISOString(),
    };
    const manifestPath = writePackageManifest(
      manifest,
      process.env.SPSE_OUTPUT_PACKAGE_MANIFEST
    );
    await testInfo.attach('package-manifest', {
      body: JSON.stringify(manifest, null, 2),
      contentType: 'application/json',
    });
    testInfo.annotations.push({
      type: 'package-manifest',
      description: manifestPath,
    });
    const { runOptionalPostalEmailValidation } = await import('../../utils/postal-email-validator.js');
    await runOptionalPostalEmailValidation({
      manifestPath,
      stages: ['flow1'],
      testInfo,
      fallbackPpkUsername: userPPK?.username || null,
    });
  });
});
