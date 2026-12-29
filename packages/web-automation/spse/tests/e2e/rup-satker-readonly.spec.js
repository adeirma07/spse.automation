import fs from 'node:fs';
import path from 'node:path';
import { test } from '../../fixtures/base.fixture.js';

test('Inventaris RUP satker terpilih tanpa membuat paket', { tag: ['@QA-T1', '@e2e'], }, async ({
  loginPage, userPPK, spseBaseUrl, nonTenderPage
}) => {
  test.skip(process.env.SPSE_RUP_DISCOVERY !== 'true', 'Opt-in pembacaan RUP.');
  test.setTimeout(1800000);
  await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, {
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT
  });
  await nonTenderPage.navigateToBuatPaket(userPPK.username, userPPK.password, {
    baseUrl: spseBaseUrl,
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT
  });
  const page = nonTenderPage.getActivePage();
  const dir = process.env.SPSE_RUP_DISCOVERY_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const satkerSearch = process.env.SPSE_RUP_DISCOVERY_SATKER_QUERY?.trim();
  const satkers = new Set(satkerSearch ? [] : [process.env.SPSE_RUP_SATKER]);
  if (satkerSearch) {
    const field = page.getByRole('region', {
      name: 'Cari RUP',
      exact: true
    }).getByRole('combobox').first();
    await field.click();
    await field.fill(satkerSearch);
    await page.waitForTimeout(700);
    let previous = '';
    for (let i = 0; i < 30; i++) {
      const optionLocator = page.getByRole('option');
      const options = await optionLocator.allTextContents();
      options.map(x => x.trim()).filter(x => x.toLocaleLowerCase('id-ID')
        .includes(satkerSearch.toLocaleLowerCase('id-ID')))
        .forEach(x => satkers.add(x));
      if (options.join('|') === previous || options.length === 0) break;
      previous = options.join('|');
      await optionLocator.nth(options.length - 1).scrollIntoViewIfNeeded({ timeout: 3000 });
      await page.waitForTimeout(350);
    }
    await page.keyboard.press('Escape');
    if (satkers.size === 0) throw new Error(`Tidak ada satker yang cocok dengan pencarian: ${satkerSearch}`);
  }
  if (process.env.SPSE_RUP_DISCOVERY_ALL === 'true') {
    const field = page.getByRole('region', {
      name: 'Cari RUP',
      exact: true
    }).getByRole('combobox').first();
    for (const query of [
      'DINAS', 'BADAN', 'SEKRETARIAT', 'SUKU DINAS', 'UNIT',
      'RUMAH SAKIT', 'KECAMATAN', 'INSPEKTORAT', 'BIRO', 'KANTOR',
      'UPT', 'PUSKESMAS', 'SEKOLAH'
    ]) {
      await field.click();
      await field.fill(query);
      await page.waitForTimeout(700);
      let previous = '';
      for (let i = 0; i < 15; i++) {
        const options = await page.getByRole('option').allTextContents();
        options.map(x => x.trim()).filter(Boolean).forEach(x => satkers.add(x));
        if (options.join('|') === previous) break;
        previous = options.join('|');
        let scrolled = false;
        for (let attempt = 0; attempt < 3 && !scrolled; attempt += 1) {
          try {
            const currentOptions = page.getByRole('option');
            await currentOptions.nth(await currentOptions.count() - 1)
              .scrollIntoViewIfNeeded({ timeout: 3000 });
            scrolled = true;
          } catch (error) {
            if (attempt === 2) throw error;
          }
        }
        await page.waitForTimeout(400);
      }
      await page.keyboard.press('Escape');
    }
  }
  const result = {
    checkedAt: new Date().toISOString(),
    scans: [],
    records: []
  };
  for (const satker of satkers) {
    await nonTenderPage.selectCombobox({
      label: 'Satuan Kerja',
      value: satker
    });
    await nonTenderPage.selectCombobox({
      label: 'Metode Pemilihan',
      value: 'Penunjukan Langsung'
    });
    if (process.env.SPSE_RUP_JENIS_PENGADAAN) {
      await nonTenderPage.selectCombobox({
        label: 'Jenis Pengadaan',
        value: process.env.SPSE_RUP_JENIS_PENGADAAN
      });
    }
    await page.waitForTimeout(1200);
    await Promise.all([...nonTenderPage.pendingRupResponses]);
    result.scans.push({
      satker,
      body: await page.getByRole('main').innerText()
    });
    result.records = [...nonTenderPage.rupRecords.values()].filter(r => (
      /penunjukan/i.test(r.procurementMethod)
      && (!process.env.SPSE_RUP_JENIS_PENGADAAN
        || r.procurementTypes?.some(type => type.toLocaleLowerCase('id-ID')
          === process.env.SPSE_RUP_JENIS_PENGADAAN.toLocaleLowerCase('id-ID')))
    ));
    fs.writeFileSync(path.join(dir, 'rup-discovery.json'), JSON.stringify(result, null, 2));
  }
  await page.screenshot({
    path: path.join(dir, 'rup-discovery.png'),
    fullPage: true
  });
});
