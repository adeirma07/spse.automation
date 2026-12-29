import { writeDiagnostic } from '../../utils/diagnostic-output.js';
import { test } from '../../fixtures/base.fixture.js';
import { NonTenderPage } from '../../pom/paket/non-tender.page.js';
import { NewUiFormPaketPage } from '../../pom/new-ui/form-paket.page.js';

test('RUP untuk ARMUDI AL001–AL004: pencarian read-only', { tag: ['@QA-T1'] }, async ({
  loginPage, userPPK, spseBaseUrl, nonTenderPage
}, testInfo) => {
  test.setTimeout(600000);
  if (process.env.ARMUDI_CREATE_PROBE === 'true' || process.env.ARMUDI_RESUME_DRAFT === 'true') {
    throw new Error('Percobaan legacy dinonaktifkan: pengguna mewajibkan pemilihan RUP dari UI baru. Draft legacy tidak boleh dilanjutkan.');
  }
  await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, { organization: 'DINAS PERHUBUNGAN' });
  if (process.env.ARMUDI_RESUME_DRAFT === 'true') {
    const page = loginPage.page;
    await page.goto('https://pengadaan.eproc.dev/spse/paketnontender/01M4T21A49DD1TEG4DCB88PKV1/edit?step=1');
    await page.getByRole('textbox', { name:'Nama Paket' }).or(page.getByPlaceholder('Masukkan nama paket')).first().waitFor({
      state:'visible',
      timeout:60000
    });
    const form = new NewUiFormPaketPage(page);
    page.on('response', async response => {
      if (response.request().method()==='POST' && response.url().includes('/paketnontender/')) writeDiagnostic('ARMUDI_SAVE_HTTP', response.status(), new URL(response.url()).pathname);
    });
    await page.waitForTimeout(2000);
    await page.getByRole('radiogroup', { name:'Kategori Penunjukan Langsung Arahan Presiden' }).getByRole('radio', {
      name:'Tidak',
      exact:true
    }).check();
    const city = page.getByRole('combobox').filter({ hasText:/Pilih Kabupaten\/Kota/ }).first();
    if (await city.isVisible()) {
      await city.click();
      await page.getByRole('option', {
        name:'KOTA CIREBON',
        exact:true
      }).click();
    }
    await page.getByPlaceholder('Masukkan nama paket').fill('[QA] [REZA] OAP ARMUDI Penunjukan Langsung');
    await page.getByPlaceholder('Masukkan detail lokasi').blur();
    await page.waitForTimeout(1000);
    await page.getByRole('button', {
      name:'Selanjutnya',
      exact:true
    }).click();
    await page.getByRole('checkbox', { name:/Afirmasi OAP/i }).waitFor({
      state:'visible',
      timeout:60000
    });
    const oap = page.getByRole('checkbox', { name:/Afirmasi OAP/i });
    writeDiagnostic('ARMUDI_OAP_CONTROL', JSON.stringify({
      count:await oap.count(),
      visible:await oap.isVisible().catch(()=>false)
    }));
    if (await oap.isVisible().catch(()=>false)) await form.selectOap();
    writeDiagnostic('ARMUDI_STEP2_FORM', await page.locator('body').innerText());
    await page.screenshot({
      path:testInfo.outputPath('armudi-oap-draft.png'),
      fullPage:true
    });
    return;
  }
  if (process.env.ARMUDI_RUP_LEGACY === 'true') {
    const page = loginPage.page;
    const legacy = page.getByRole('link', { name: /legacy/i }).or(page.getByRole('button', { name: /legacy/i })).first();
    await legacy.click();
    await page.waitForLoadState('domcontentloaded');
    await page.getByRole('link', {
      name: 'Daftar Paket',
      exact: true
    }).click();
    if (await legacy.isVisible()) await legacy.click();
    await page.getByRole('link', {
      name: 'Non Tender',
      exact: true
    }).first().click();
    await page.getByRole('link', {
      name: 'Buat Paket',
      exact: true
    }).click();
    await page.waitForLoadState('domcontentloaded');
    if (process.env.ARMUDI_CREATE_PROBE === 'true') {
      await page.locator('#tahun').selectOption('2026');
      await page.locator('#satker').selectOption({ label:'DINAS KESEHATAN' });
      await page.locator('#jenisId').selectOption('3');
      await page.locator('#metodepemilihan').selectOption('7');
      await page.getByRole('cell', {
        name:'66120703',
        exact:true
      }).waitFor({
        state:'visible',
        timeout:60000
      });
      const legacyPage = new NonTenderPage(page);
      await legacyPage.selectRencanaAndCreatePaket({
        rupId:'66120703',
        metodeLabel:'Penunjukan Langsung',
        plannedHps:13000000
      });
      writeDiagnostic('ARMUDI_DRAFT_URL', page.url());
      writeDiagnostic('ARMUDI_DRAFT_FORM', await page.locator('body').innerText());
      await page.screenshot({
        path:testInfo.outputPath('armudi-new-draft.png'),
        fullPage:true
      });
      return;
    }
    const satkers = await page.locator('#satker option').evaluateAll(options => options.filter(option => /DINAS KESEHATAN|PERENCANAAN|TATA RUANG|PERUMAHAN|LINGKUNGAN HIDUP|DINAS PERHUBUNGAN/.test(option.text)).map(option=>({
      text:option.text,
      value:option.value
    })));
    const results = [];
    for (const satker of satkers) {
      await page.locator('#tahun').selectOption('2026');
      await page.locator('#satker').selectOption(satker.value);
      await page.locator('#jenisId').selectOption('3');
      await page.locator('#metodepemilihan').selectOption('7');
      await page.waitForTimeout(3000);
      const processing = page.locator('.dataTables_processing:visible').first();
      if (await processing.isVisible()) await processing.waitFor({
        state:'hidden',
        timeout:60000
      });
      const rows = await page.locator('table tbody').allInnerTexts();
      const result = {
        satker:satker.text,
        rows
      };
      results.push(result);
      writeDiagnostic('LEGACY_RUP_RESULT', JSON.stringify(result));
      await page.screenshot({
        path:testInfo.outputPath(`legacy-rup-${results.length}.png`),
        fullPage:true
      });
    }
    await testInfo.attach('armudi-legacy-rup-results', {
      body:JSON.stringify(results, null, 2),
      contentType:'application/json'
    });
    return;
  }
  await nonTenderPage.navigateToBuatPaket(userPPK.username, userPPK.password, {
    baseUrl: spseBaseUrl,
    organization: 'DINAS PERHUBUNGAN'
  });
  const page = nonTenderPage.getActivePage();
  const satkerField = page.getByRole('region', {
    name: 'Cari RUP',
    exact: true
  }).getByRole('combobox').first();
  const seen = new Set();
  const results = [];
  for (const query of ['DINAS KESEHATAN', 'PERENCANAAN', 'TATA RUANG', 'PERUMAHAN', 'LINGKUNGAN', 'PERHUBUNGAN']) {
    await satkerField.click();
    await satkerField.fill(query);
    await page.waitForTimeout(1000);
    const options = await page.getByRole('option').allTextContents();
    await page.keyboard.press('Escape');
    for (const option of options) {
      const satker = option.trim();
      if (seen.has(satker)) continue;
      seen.add(satker);
      await nonTenderPage.selectCombobox({
        label: 'Satuan Kerja',
        value: satker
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
      await page.waitForTimeout(2000);
      const rows = await page.getByRole('row').filter({
        has: page.getByRole('button', {
          name: 'Tambah',
          exact: true
        })
      }).allInnerTexts();
      const matches = rows.filter(row => /Penunjukan langsung/i.test(row) && /Konsultansi/i.test(row));
      results.push({
        satker,
        rows: matches
      });
      writeDiagnostic('ARMUDI_RUP_SATKER', JSON.stringify({
        satker,
        rows: matches
      }));
    }
  }
  await testInfo.attach('armudi-rup-candidates', {
    body: JSON.stringify(results, null, 2),
    contentType: 'application/json'
  });
  await page.screenshot({
    path: testInfo.outputPath('armudi-rup-filter.png'),
    fullPage: true
  });
});
