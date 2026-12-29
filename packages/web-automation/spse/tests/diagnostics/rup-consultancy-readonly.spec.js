import { writeDiagnostic } from '../../utils/diagnostic-output.js';
import { test } from '../../fixtures/base.fixture.js';

test('Cari RUP konsultansi konstruksi Penunjukan Langsung tanpa membuat paket', { tag: ['@QA-T1'] }, async ({
  loginPage, userPPK, spseBaseUrl, nonTenderPage,
}, testInfo) => {
  test.setTimeout(600000);
  await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, { organization: 'DINAS PERHUBUNGAN' });
  await nonTenderPage.navigateToBuatPaket(userPPK.username, userPPK.password, {
    baseUrl: spseBaseUrl,
    organization: 'DINAS PERHUBUNGAN'
  });
  const page = nonTenderPage.getActivePage();
  const candidates = [];
  const satker = page.getByRole('region', {
    name: 'Cari RUP',
    exact: true
  }).getByRole('combobox').first();
  await satker.click();
  await satker.fill('');
  await page.getByRole('option').first().waitFor();
  const availableSatkers = await page.getByRole('option').allTextContents();
  await page.keyboard.press('Escape');
  const allSatkers = [...new Set(['DINAS KESEHATAN', ...availableSatkers.map(s => s.trim())])];
  for (const satkerQuery of allSatkers) {
    await nonTenderPage.selectCombobox({
      label: 'Satuan Kerja',
      value: satkerQuery
    });
    await page.waitForTimeout(1000);
    await nonTenderPage.selectCombobox({
      label: 'Jenis Pengadaan',
      value: 'Jasa Konsultansi'
    });
    await nonTenderPage.selectCombobox({
      label: 'Metode Pemilihan',
      value: 'Penunjukan Langsung'
    });
    const rows = page.getByRole('row').filter({
      has: page.getByRole('button', {
        name: 'Tambah',
        exact: true
      })
    });
    await page.waitForTimeout(1500);
    const text = (await rows.allInnerTexts()).filter(t => /Penunjukan langsung/i.test(t) && /Konsultansi/i.test(t));
    candidates.push({
      satkerQuery,
      rows: text
    });
    writeDiagnostic('RUP_SATKER', JSON.stringify({
      satkerQuery,
      count: text.length
    }));
    if (text.length) break;
  }
  await testInfo.attach('rup-candidates', {
    body: JSON.stringify(candidates, null, 2),
    contentType: 'application/json'
  });
  await page.screenshot({
    path: testInfo.outputPath('rup-candidates.png'),
    fullPage: true
  });
  writeDiagnostic('RUP_CANDIDATES', JSON.stringify(candidates));
});
