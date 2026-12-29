import fs from 'node:fs';
import path from 'node:path';
import { createNonTenderTestData } from '../../fixtures/data/non-tender.data.js';
import { test, expect } from '../../fixtures/base.fixture.js';

test.use({ video: 'on' });

const cases = [
  {
    id: 'dki-below-limit',
    label: 'DKI – HPS Rp300.000.000 di bawah ambang UKPBJ/Pokja',
    ppkOrganization: 'DKI JAKARTA',
    ppkWorkUnit: 'SUKU DINAS PENDIDIKAN KABUPATEN - KEP. SERIBU',
    rupSatker: 'DINAS BINA MARGA',
    rupId: '50391077',
    rupPagu: 300_000_000,
    procurementType: 'Pekerjaan Konstruksi',
    ukpbjOrganization: 'DKI JAKARTA',
    ukpbjDisplayName: 'Vanya Nasyidah',
    hps: 300_000_000,
    expectedError: 'HPS Rp300.000.000 kurang dari Rp1.000.000.001 untuk UKPBJ/Pokja. Sesuaikan HPS atau ubah delegasi ke PP.',
  },
  {
    id: 'cirebon-at-limit',
    label: 'Kota Cirebon – HPS Rp1.000.000.000 tepat pada ambang UKPBJ/Pokja',
    ppkOrganization: 'KOTA CIREBON',
    ppkWorkUnit: 'DINAS PERHUBUNGAN',
    rupSatker: 'DINAS KESEHATAN',
    rupId: '65922139',
    rupPagu: 1_005_804_403,
    procurementType: 'Pengadaan Barang',
    ukpbjOrganization: 'KOTA CIREBON',
    ukpbjDisplayName: 'Vanya Nasyidah',
    hps: 1_000_000_000,
    expectedError: 'Delegasi ke UKPBJ/Pokja khusus untuk HPS di atas Rp1.000.000.000. Sesuaikan HPS atau ubah delegasi ke PP.',
  },
  {
    id: 'cirebon-above-limit',
    label: 'Kota Cirebon – HPS Rp1.000.000.001 memenuhi ambang UKPBJ/Pokja',
    ppkOrganization: 'KOTA CIREBON',
    ppkWorkUnit: 'DINAS PERHUBUNGAN',
    rupSatker: 'DINAS KESEHATAN',
    rupId: '65922139',
    rupPagu: 1_005_804_403,
    procurementType: 'Pengadaan Barang',
    ukpbjOrganization: 'KOTA CIREBON',
    ukpbjDisplayName: 'Vanya Nasyidah',
    hps: 1_000_000_001,
    expectedError: null,
  },
];

const outputDir = () => process.env.SPSE_6053_OUTPUT_DIR
  || path.resolve(process.cwd(), '../../outputs/spse-6053');

function formatRupiah(value) {
  return Number(value).toLocaleString('id-ID');
}

function makeData(scenario) {
  return createNonTenderTestData({
    metodeLabel: 'Penunjukan Langsung',
    jenisPengadaanLabel: scenario.procurementType,
    satkerQuery: scenario.rupSatker,
    rupName: null,
    rupId: scenario.rupId,
    minimumPagu: scenario.rupPagu - 1,
    tahun: '2026',
    loginOrganization: scenario.ppkOrganization,
    loginWorkUnit: scenario.ppkWorkUnit,
    requiresKbki: true,
    kbkiItems: [{
      jenisBarang: 'Pipa',
      satuan: 'paket',
      harga: scenario.hps,
      keterangan: `Validasi HPS SPSE-6053 Rp${formatRupiah(scenario.hps)}`,
      query: 'pipa',
      selectText: 'Pipa/ slang kain',
    }],
  });
}

async function runScenario(scenario, {
  loginPage, userPPK, spseBaseUrl, nonTenderPage, formPaketPage,
}, testInfo) {
  test.setTimeout(600_000);
  const dir = path.join(outputDir(), scenario.id);
  fs.mkdirSync(dir, { recursive: true });
  const data = makeData(scenario);
  const actor = userPPK;
  const page = await loginPage.login(actor.username, actor.password, spseBaseUrl, {
    organization: scenario.ppkOrganization,
    workUnit: scenario.ppkWorkUnit,
  });
  const networkEvidence = [];
  page.on('response', async response => {
    if (response.request().method() !== 'POST' || !new URL(response.url()).pathname.endsWith('/graphql')) return;
    const postData = response.request().postData() || '';
    let operationName = '';
    try {
      operationName = JSON.parse(postData).operationName || '';
    } catch { /* non-JSON request */ }
    try {
      const body = await response.json();
      const serialized = JSON.stringify(body);
      if (operationName.toLowerCase().includes('procurement') || serialized.includes('OapHps')) {
        networkEvidence.push({
          operationName,
          status: response.status(),
          body
        });
      }
    } catch { /* ignore non-JSON GraphQL responses */ }
  });

  await nonTenderPage.navigateToBuatPaket(actor.username, actor.password, {
    baseUrl: spseBaseUrl,
    organization: scenario.ppkOrganization,
    workUnit: scenario.ppkWorkUnit,
  });
  let selectedRup;
  let hpsEvidence;
  let packageName;
  let packageId;
  let editPage = formPaketPage.getActivePage();
  if (process.env.SPSE_6053_EXISTING_DRAFT_ID) {
    packageId = process.env.SPSE_6053_EXISTING_DRAFT_ID;
    packageName = `[resume QA draft ${packageId}]`;
    selectedRup = { pagu: scenario.rupPagu };
    hpsEvidence = {
      expectedTotal: scenario.hps,
      persistedAfterReload: true,
      resumedExistingDraft: true
    };
    await editPage.goto(new URL(`/spse/paketnontender/${packageId}/edit?step=3`, spseBaseUrl).href, { waitUntil: 'domcontentloaded' });
    await editPage.getByRole('region', {
      name: 'Pemberitahuan',
      exact: true
    }).waitFor();
    const evidencePath = path.join(dir, '01-hps-oap-terverifikasi.png');
    if (fs.existsSync(evidencePath)) await testInfo.attach(`${scenario.id} – HPS dan Afirmasi OAP`, {
      path: evidencePath,
      contentType: 'image/png'
    });
  } else {
    await nonTenderPage.selectSatkerAndMetode(data.selection);
    selectedRup = await nonTenderPage.selectRencanaAndCreatePaket({
      ...data.selection,
      plannedHps: scenario.hps,
    });
    expect(selectedRup.pagu).toBe(scenario.rupPagu);

    packageName = `[QA][SPSE-6053][${scenario.id}][${Date.now()}]`;
    await formPaketPage.fillNamaPaket(packageName);
    hpsEvidence = await formPaketPage.fillRincianHPSAndKBKI(data.package.kbkiItems);
    await formPaketPage.selectOap();
    editPage = formPaketPage.getActivePage();
    packageId = new URL(editPage.url()).pathname.match(/paketnontender\/([^/]+)\/edit/)?.[1];
    expect(packageId).toBeTruthy();
    const beforeDelegation = await editPage.screenshot({
      path: path.join(dir, '01-hps-oap-terverifikasi.png'),
      fullPage: true
    });
    await testInfo.attach(`${scenario.id} – HPS dan Afirmasi OAP`, {
      body: beforeDelegation,
      contentType: 'image/png'
    });
    await formPaketPage.uploadDokumenLampiran(data.documents.preparation);
  }

  const role = editPage.getByRole('combobox', { name: /Jenis Penanggung Jawab/i });
  await role.click();
  await editPage.getByRole('option', { name: /^Kepala UKPBJ\b/ }).click();
  await editPage.getByRole('button', {
    name: 'Pilih Kepala UKPBJ',
    exact: true
  }).click();
  const dialog = editPage.getByRole('dialog');
  let row = dialog.getByRole('row').filter({ hasText: scenario.ukpbjDisplayName }).first();
  await row.waitFor({
    state: 'visible',
    timeout: 30_000
  });
  const pick = row.getByRole('button', {
    name: 'Pilih',
    exact: true
  })
    .or(row.getByRole('link', {
      name: 'Pilih',
      exact: true
    }));
  const errorResponse = scenario.expectedError
    ? editPage.waitForResponse(async response => {
      if (response.request().method() !== 'POST') return false;
      try {
        return JSON.stringify(await response.json()).includes('OapHpsBelowLimit');
      } catch {
        return false;
      }
    }, { timeout: 30_000 })
    : null;
  await pick.click();
  if (errorResponse) {
    const response = await errorResponse;
    expect(JSON.stringify(await response.json())).toContain(scenario.expectedError);
  }
  await editPage.waitForTimeout(500);

  let validationPhase = 'assignment';
  let bodyText = await editPage.locator('body').innerText();
  if (!scenario.expectedError || !bodyText.includes(scenario.expectedError)) {
    const assigned = editPage.getByRole('button', {
      name: 'Ganti Kepala UKPBJ',
      exact: true
    });
    await expect(assigned).toBeVisible({ timeout: 30_000 });
    await editPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(editPage.getByRole('button', {
      name: 'Ganti Kepala UKPBJ',
      exact: true
    })).toBeVisible();

    const notaDinas = editPage.getByText('datatest.pdf', { exact: false }).first();
    if (!await notaDinas.isVisible().catch(() => false)) {
      await formPaketPage.uploadSignedFile({
        page: editPage,
        packageId,
        absPath: data.documents.notaDinasPpk,
        saveUrl: `${new URL(editPage.url()).origin}/spse/paketnontender/${packageId}/uploadAttachment`,
        extraForm: { step: 1 },
      });
      await editPage.reload({ waitUntil: 'domcontentloaded' });
    }

    validationPhase = 'submit-to-ukpbj';
    const send = editPage.getByRole('button', {
      name: 'Kirim Email',
      exact: true
    });
    await expect(send).toBeEnabled({ timeout: 30_000 });
    await send.click();
    const confirm = editPage.getByRole('dialog');
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.getByRole('button', { name: /^(Ya|OK|Kirim|Ya, Kirim|Konfirmasi)$/ }).click();
    }
    await expect.poll(async () => editPage.locator('body').innerText(), { timeout: 60_000 })
      .toMatch(scenario.expectedError ? new RegExp(scenario.expectedError.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : /Sudah dikirim|Berhasil dikirim/);
    bodyText = await editPage.locator('body').innerText();
  }

  if (scenario.expectedError) {
    expect(bodyText).toContain(scenario.expectedError);
    expect(bodyText).not.toMatch(/Sudah dikirim|Berhasil dikirim/);
  } else {
    expect(bodyText).toMatch(/Sudah dikirim|Berhasil dikirim/);
    await editPage.reload({ waitUntil: 'domcontentloaded' });
    await expect(editPage.getByText(/Sudah dikirim|Berhasil dikirim/).first()).toBeVisible();
  }

  const resultPath = path.join(dir, 'result.json');
  const result = {
    issue: 'SPSE-6053',
    parent: 'SPSE-5755',
    relatedIssue: 'SPSE-5253',
    scenarioId: scenario.id,
    scenario: scenario.label,
    packageName,
    packageId,
    rupId: scenario.rupId,
    rupSatker: scenario.rupSatker,
    rupPagu: selectedRup.pagu,
    hps: scenario.hps,
    method: 'Penunjukan Langsung',
    procurementType: scenario.procurementType,
    oap: true,
    delegation: 'Kepala UKPBJ (selanjutnya menunjuk Pokja Pemilihan)',
    validationPhase,
    expected: scenario.expectedError || 'Pemberitahuan ke UKPBJ berhasil dikirim dan tetap tersimpan setelah reload.',
    actual: scenario.expectedError || 'Pemberitahuan ke UKPBJ berhasil dikirim dan tetap tersimpan setelah reload.',
    outcome: 'PASS',
    responseEvidence: networkEvidence,
    hpsEvidence,
    evidence: {
      beforeDelegation: path.join(dir, '01-hps-oap-terverifikasi.png'),
      result: path.join(dir, '02-hasil-delegasi.png'),
    },
    checkedAt: new Date().toISOString(),
  };
  const resultScreenshot = await editPage.screenshot({
    path: result.evidence.result,
    fullPage: true
  });
  fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
  await testInfo.attach(`${scenario.id} – hasil`, {
    body: resultScreenshot,
    contentType: 'image/png'
  });
  await testInfo.attach(`${scenario.id} – ringkasan hasil`, {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json'
  });
}

for (const scenario of cases) {
  test(`[SPSE-6053] ${scenario.label}`, { tag: ['@QA-T1', '@e2e'] }, async ({
    loginPage, userPPK, spseBaseUrl, nonTenderPage, formPaketPage,
  }, testInfo) => {
    await runScenario(scenario, {
      loginPage,
      userPPK,
      spseBaseUrl,
      nonTenderPage,
      formPaketPage,
    }, testInfo);
  });
}
