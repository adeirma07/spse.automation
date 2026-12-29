import { test, expect } from '../../fixtures/base.fixture.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test.describe.configure({ mode: 'serial', });

async function openFreshDraft({
  spseBaseUrl,
  userPPK,
  data,
  loginPage,
  nonTenderPage,
  formPaketPage,
  suffix,
}) {
  await loginPage.login(
    userPPK.username,
    userPPK.password,
    spseBaseUrl,
    { organization: data.selection.loginOrganization, }
  );
  await nonTenderPage.navigateToBuatPaket(
    userPPK.username,
    userPPK.password,
    {
      baseUrl: spseBaseUrl,
      organization: data.selection.loginOrganization,
    }
  );
  await nonTenderPage.selectSatkerAndMetode(data.selection);
  const selectedRup = await nonTenderPage.selectRencanaAndCreatePaket({ ...data.selection, });
  await formPaketPage.fillNamaPaket(
    `[QA NEGATIVE ${suffix}] ${Date.now()} - ${selectedRup.nama}`
  );
  return {
    page: formPaketPage.getActivePage(),
    selectedRup,
  };
}

async function openHpsTable(page) {
  const link = page.getByRole('link', { name: 'Rincian HPS', });
  await link.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await link.click();
  const row = page.locator('#tbl-rincian tbody tr').first();
  await row.waitFor({
    state: 'visible',
    timeout: 60000,
  });
  return row;
}

async function fillCell(page, row, column, value) {
  const cell = row.locator('td').nth(column);
  await cell.dblclick();
  const editor = page.locator(
    'textarea.handsontableInput:visible, #tbl-rincian textarea:visible, #tbl-rincian input[type="text"]:visible'
  ).last();
  await editor.waitFor({
    state: 'visible',
    timeout: 5000,
  });
  await editor.fill(String(value));
  await editor.press('Enter');
}

async function readFeedback(page) {
  const selectors = [
    '#alert:visible',
    '.alert:visible',
    '.help-block:visible',
    '.invalid-feedback:visible',
    '.bootstrap-dialog-message:visible',
    '.modal-dialog:visible',
  ];
  const messages = [];
  for (const selector of selectors) {
    const texts = await page.locator(selector).allTextContents().catch(() => []);
    messages.push(...texts);
  }
  return [...new Set(messages.map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean))];
}

test('SPSE-F01-009 menolak HPS melebihi pagu', { tag: ['@QA-T1', '@feature:flow1-negative'], }, async ({
  spseBaseUrl,
  userPPK,
  healthGoodsDirectAppointmentData: data,
  loginPage,
  nonTenderPage,
  formPaketPage,
}, testInfo) => {
  test.setTimeout(300000);
  const { page, selectedRup, } = await openFreshDraft({
    spseBaseUrl,
    userPPK,
    data,
    loginPage,
    nonTenderPage,
    formPaketPage,
    suffix: 'F01-009',
  });
  // The RUP list abbreviates values (for example, `Rp 10,5 M`), so
  // `selectedRup.pagu` is only an approximate value parsed from the table.
  // Use an unmistakably larger value to avoid a false positive caused by
  // comparing against the rounded list value instead of the exact RUP pagu.
  const invalidHps = 20_000_000_000;
  const invalidItems = [{
    ...data.package.kbkiItems[0],
    harga: invalidHps,
    keterangan: 'NEGATIVE TEST - HPS melebihi pagu',
  }];

  let helperError = null;
  try {
    await formPaketPage.fillRincianHPSAndKBKI(invalidItems);
  } catch (error) {
    helperError = error;
  }
  const feedback = await readFeedback(page);
  await captureGuideStep(page, {
    instruction: 'Validasi HPS yang melebihi pagu ditampilkan',
    action: 'Validasi',
    target: page.locator('#alert:visible, .alert:visible, .modal-dialog:visible').first(),
    expected: 'HPS tidak tersimpan dan paket tidak dapat dilanjutkan.',
  });
  await testInfo.attach('diagnostic', {
    body: JSON.stringify({
      selectedRup,
      selectedRupPaguIsApproximate: true,
      invalidHps,
      feedback,
      helperError: helperError?.message,
    }, null, 2),
    contentType: 'application/json',
  });

  const accepted = helperError === null;
  expect(accepted, `DEFECT: HPS ${invalidHps} diterima untuk pagu ${selectedRup.pagu}. Feedback: ${feedback.join(' | ')}`).toBe(false);
});

test('SPSE-F01-013 menolak KBKI wajib tanpa klik Tambah', { tag: ['@QA-T1', '@feature:flow1-negative'], }, async ({
  spseBaseUrl,
  userPPK,
  healthGoodsDirectAppointmentData: data,
  loginPage,
  nonTenderPage,
  formPaketPage,
}, testInfo) => {
  test.setTimeout(300000);
  const { page, selectedRup, } = await openFreshDraft({
    spseBaseUrl,
    userPPK,
    data,
    loginPage,
    nonTenderPage,
    formPaketPage,
    suffix: 'F01-013',
  });
  const row = await openHpsTable(page);
  const item = data.package.kbkiItems[0];
  await fillCell(page, row, 0, item.jenisBarang);
  await fillCell(page, row, 1, item.satuan);
  await fillCell(page, row, 3, item.harga);
  await fillCell(page, row, 6, 'NEGATIVE TEST - KBKI tidak ditambahkan');

  const save = page.getByRole('button', { name: ' Simpan', });
  await captureGuideStep(page, {
    instruction: 'Klik Simpan tanpa menekan Tambah pada modal KBKI',
    action: 'Klik',
    target: save,
    expected: 'Sistem menolak penyimpanan karena KBKI wajib masih kosong.',
  });
  await save.click();
  await page.waitForTimeout(2000);
  const feedback = await readFeedback(page);
  const tableText = await page.locator('#tbl-rincian').innerText();
  const success = feedback.some((text) => /berhasil|tersimpan/i.test(text));
  await captureGuideStep(page, {
    instruction: 'Periksa hasil validasi KBKI wajib',
    action: 'Validasi',
    target: page.locator('#alert:visible, .alert:visible, .modal-dialog:visible').first(),
    expected: 'Pesan validasi KBKI terlihat dan tidak ada penyimpanan sukses.',
  });
  await testInfo.attach('diagnostic', {
    body: JSON.stringify({
      selectedRup,
      feedback,
      success,
      tableText,
    }, null, 2),
    contentType: 'application/json',
  });
  expect(success, `DEFECT: HPS tersimpan walau KBKI wajib tidak ditambahkan. Feedback: ${feedback.join(' | ')}`).toBe(false);
  expect(feedback.join(' ')).toMatch(/KBKI|wajib|lengkap|harus/i);
});

test('SPSE-F01-011 menolak lanjut tanpa dokumen wajib', { tag: ['@QA-T1', '@feature:flow1-negative'], }, async ({
  spseBaseUrl,
  userPPK,
  healthGoodsDirectAppointmentData: data,
  loginPage,
  nonTenderPage,
  formPaketPage,
}, testInfo) => {
  test.setTimeout(300000);
  const { page, selectedRup, } = await openFreshDraft({
    spseBaseUrl,
    userPPK,
    data,
    loginPage,
    nonTenderPage,
    formPaketPage,
    suffix: 'F01-011',
  });
  await formPaketPage.fillRincianHPSAndKBKI(data.package.kbkiItems);

  const next = page.locator(
    'button:has-text("Selanjutnya"), a:has-text("Selanjutnya")'
  ).first();
  const nextVisible = await next.isVisible({ timeout: 5000, }).catch(() => false);
  if (nextVisible) {
    await captureGuideStep(page, {
      instruction: 'Klik Selanjutnya tanpa mengunggah dokumen persiapan wajib',
      action: 'Klik',
      target: next,
      expected: 'Sistem tetap di Step 2 dan menampilkan peringatan dokumen wajib.',
    });
    await next.click();
    await page.waitForTimeout(2500);
  }
  const feedback = await readFeedback(page);
  const movedToStep3 = /[?&]step=3(?:&|$)/.test(page.url());
  const warning = page.getByText(
    'Harap melengkapi Dokumen Persiapan Pengadaan!',
    { exact: true, }
  );
  await captureGuideStep(page, {
    instruction: 'Periksa validasi dokumen persiapan wajib',
    action: 'Validasi',
    target: warning,
    expected: 'Step 3 tidak terbuka sebelum seluruh dokumen wajib tersedia.',
  });
  await testInfo.attach('diagnostic', {
    body: JSON.stringify({
      selectedRup,
      feedback,
      nextVisible,
      movedToStep3,
      url: page.url(),
    }, null, 2),
    contentType: 'application/json',
  });
  expect(movedToStep3, `DEFECT: Step 3 terbuka tanpa dokumen wajib. Feedback: ${feedback.join(' | ')}`).toBe(false);
  await expect(warning).toBeVisible();
  expect(feedback.join(' ')).toMatch(/Dokumen|Persiapan|lengkap|wajib|Harap/i);
});
