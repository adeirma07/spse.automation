import { NonTenderPage } from './non-tender.page.js';

export function chooseTenderRup(candidates, {
  rupId, rupName, plannedHps
}) {
  if (!Number.isFinite(plannedHps) || plannedHps <= 0) throw new Error('HPS Tender harus positif.');
  const matching = candidates.filter(item => (!rupId || item.rupId === rupId)
    && (!rupName || item.text.includes(rupName)));
  if (rupId && matching.length !== 1) throw new Error(`RUP ${rupId} harus cocok tepat satu baris.`);
  const candidate = matching.find(item => Number.isFinite(item.pagu) && item.pagu >= plannedHps);
  if (!candidate) throw new Error('Tidak ada RUP Tender pada filter satker/jenis yang sesuai dan memiliki pagu cukup untuk HPS.');
  return candidate;
}

export class TenderPage extends NonTenderPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    super(page);
  }

  async availableRups() {
    const page = this.getActivePage();
    await this.waitForRupTableReady();
    const rows = page.locator('table tbody tr').filter({ has: page.locator('input[type="checkbox"]:not([disabled]), .dt-checkboxes') }).filter({
      has: page.getByRole('cell', {
        name: 'Tender',
        exact: true
      })
    });
    const candidates = [];
    for (const row of await rows.all()) {
      const cells = (await row.locator('td').allTextContents()).map(text => text.replace(/\s+/g, ' ').trim());
      const ids = cells.filter(text => /^\d{7,}$/.test(text));
      if (ids.length !== 1) continue;
      const text = cells.join(' | ');
      candidates.push({
        rupId: ids[0],
        text,
        pagu: this.parseLargestRupiah(text)
      });
    }
    return candidates;
  }

  async chooseEligibleRup({
    rupId, rupName, plannedHps
  }) {
    const candidates = await this.availableRups();
    return chooseTenderRup(candidates, {
      rupId,
      rupName,
      plannedHps
    });
  }

  async discoverEligibleRupAcrossSatkers({
    selection, years, plannedHps, rupId, rupName
  }) {
    const page = this.getActivePage();
    const satkers = await page.locator('#satker option').evaluateAll(options => options
      .map(option => ({
        value: option.value,
        label: option.textContent.trim()
      }))
      .filter(option => option.value && option.label && !/pilih satuan kerja/i.test(option.label)));
    const orderedSatkers = [
      ...satkers.filter(option => option.label.toLowerCase() === selection.satkerQuery.toLowerCase()),
      ...satkers.filter(option => option.label.toLowerCase() !== selection.satkerQuery.toLowerCase()),
    ];
    const availableYears = years.filter(year => /^\d{4}$/.test(year));
    for (const year of availableYears) {
      for (const satker of orderedSatkers) {
        await this.selectSatkerAndMetode({
          ...selection,
          satkerQuery: satker.label,
          tahun: year
        });
        try {
          const rup = await this.chooseEligibleRup({
            rupId,
            rupName,
            plannedHps
          });
          return {
            ...rup,
            satker: satker.label,
            tahun: year
          };
        } catch (error) {
          if (rupId && /harus cocok tepat satu baris/.test(error.message)) continue;
          if (!/Tidak ada RUP Tender/.test(error.message)) throw error;
        }
      }
    }
    return null;
  }

  async navigateToBuatPaket() {
    const page = this.getActivePage();
    const daftarPaketLink = page.getByRole('link', {
      name: 'DAFTAR PAKET',
      exact: true
    });
    const tenderLink = page.getByRole('link', {
      name: 'Tender',
      exact: true
    });
    const buatPaketLink = page.getByRole('link', {
      name: 'Buat Paket',
      exact: true
    });

    await daftarPaketLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await daftarPaketLink.click();
    await tenderLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await tenderLink.click();
    await buatPaketLink.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await buatPaketLink.click();
    await page.waitForLoadState('domcontentloaded');
  }

  async selectSatkerAndMetode({
    tahun, satkerQuery, metodeLabel, jenisPengadaanLabel
  }) {
    const page = this.getActivePage();
    // Each change submits the filter form and reloads the page. Wait for that
    // response before touching the next select; duplicate change events race.
    const selectFilter = async (selector, label, parameter) => {
      const select = page.locator(selector);
      await select.waitFor({ state: 'attached' });
      const option = select.locator('option').filter({ hasText: label });
      const value = await option.evaluateAll((options, exactLabel) => {
        return options.find(item => item.textContent.trim() === exactLabel)?.value;
      }, label);
      if (value === undefined) throw new Error(`Pilihan ${label} tidak tersedia.`);
      if (await select.inputValue() !== value) {
        await Promise.all([
          page.waitForResponse(response => {
            const url = new URL(response.url());
            return response.request().isNavigationRequest()
              && url.pathname === '/spse/rencana'
              && url.searchParams.get(parameter) === value;
          }),
          select.selectOption(value, { force: true }),
        ]);
        await page.waitForLoadState('domcontentloaded');
      }
      await this.waitForRupTableReady({ requireRow: false });
      if (await page.locator(selector).inputValue() !== value) {
        throw new Error(`Filter ${label} tidak persisten setelah reload.`);
      }
    };
    await selectFilter('#tahun', tahun, 'tahun');
    await selectFilter('#satker', satkerQuery, 'satkerId');
    await selectFilter('#metodepemilihan', metodeLabel, 'metodePemilihan');
    if (jenisPengadaanLabel) await selectFilter('#jenisId', jenisPengadaanLabel, 'jenisId');
    // Update RUP returns to an unfiltered table; use it only as an explicit
    // synchronization operation, never after applying the Tender filter.
  }
}
