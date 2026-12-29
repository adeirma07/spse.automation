import { NonTenderPage } from '../paket/non-tender.page.js';
import { validateHpsAgainstPagu } from '../../utils/flow-integrity.js';

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Page object khusus halaman rencana Non-Tender React/New UI. */
export class NewUiNonTenderPage extends NonTenderPage {
  constructor(page) {
    super(page);
    this.rupRecords = new Map();
    this.pendingRupResponses = new Set();
    page.on('response', response => {
      if (new URL(response.url()).pathname !== '/graphql') return;
      const pending = response.json().then(body => {
        const visit = value => {
          if (!value || typeof value !== 'object') return;
          if (value.__typename === 'RUP' && value.rupCode != null) {
            this.rupRecords.set(String(value.rupCode), value);
          }
          for (const child of Object.values(value)) visit(child);
        };
        visit(body);
      }).catch(() => null);
      this.pendingRupResponses.add(pending);
      void pending.finally(() => this.pendingRupResponses.delete(pending));
    });
  }

  async selectCombobox({ label, value }) {
    const page = this.getActivePage();
    const field = page.getByRole('region', {
      name: 'Cari RUP',
      exact: true
    })
      .getByText(new RegExp(`^${escapeRegExp(label)}\\s*\\*?$`))
      .locator('xpath=following::*[@role="combobox"][1]');
    await field.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await field.click();
    await field.fill(value);
    const normalized = value.replace(/^Pengadaan\s+/i, '');
    const exactOptionPattern = text => new RegExp(
      `^${text.trim().split(/[\s-]+/).map(escapeRegExp).join('[\\s-]+')}\\s*$`,
      'i'
    );
    // Search highlights repeat the query inside longer option labels. Match
    // the complete accessible option name rather than those nested spans.
    await page.getByRole('option', { name: exactOptionPattern(value), }).or(page.getByRole('option', { name: exactOptionPattern(normalized), })).click();
  }

  async selectSatkerAndMetode({
    tahun, satkerQuery, metodeLabel, jenisPengadaanLabel
  }) {
    await this.selectCombobox({
      label: 'Satuan Kerja',
      value: satkerQuery
    });
    if (tahun) await this.selectCombobox({
      label: 'Tahun Anggaran',
      value: tahun
    });
    await this.selectCombobox({
      label: 'Metode Pemilihan',
      value: metodeLabel
    });
    if (jenisPengadaanLabel) {
      const normalizedJenis = /^Jasa\s+Konsultansi\b/i.test(jenisPengadaanLabel)
        ? 'Jasa Konsultansi'
        : jenisPengadaanLabel;
      await this.selectCombobox({
        label: 'Jenis Pengadaan',
        value: normalizedJenis,
      });
    }
    await this.getActivePage().getByRole('table').first()
      .waitFor({
        state: 'visible',
        timeout: 30000
      });
  }

  async selectRencanaAndCreatePaket({
    rupIndex, rupPosition, rupId, rupName, metodeLabel, minimumPagu, plannedHps, beforeCreate
  }) {
    const page = this.getActivePage();
    const rows = page.getByRole('row')
      .filter({
        has: page.getByRole('button', {
          name: 'Tambah',
          exact: true
        })
      })
      .filter({ hasText: new RegExp(escapeRegExp(metodeLabel), 'i') });
    await rows.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    let target = rows.first();
    let pagu = null;
    if (rupId) {
      target = rows.filter({
        has: page.getByRole('cell', {
          name: String(rupId),
          exact: true
        })
      });
      if (await target.count() !== 1) throw new Error(`RUP ${rupId} harus cocok tepat satu baris.`);
    } else if (rupName) target = rows.filter({ hasText: rupName }).first();
    else if (minimumPagu) {
      for (let index = 0; index < await rows.count(); index += 1) {
        const candidate = rows.nth(index);
        const candidatePagu = this.parseLargestRupiah(await candidate.innerText());
        if (candidatePagu > minimumPagu) {
          target = candidate;
          pagu = candidatePagu;
          break;
        }
      }
      if (pagu === null) throw new Error(`Tidak ada RUP dengan pagu di atas Rp${minimumPagu.toLocaleString('id-ID')}.`);
    } else if (typeof (rupPosition ?? rupIndex) === 'number') {
      const position = rupPosition ?? rupIndex;
      const count = await rows.count();
      if (!Number.isInteger(position) || position < 1 || position > count) {
        throw new Error(`Urutan RUP ${position} tidak tersedia; jumlah kandidat ${count}.`);
      }
      target = rows.nth(position - 1);
    }
    const rowText = (await target.innerText()).replace(/\s+/g, ' ').trim();
    await Promise.all([...this.pendingRupResponses]);
    const rupRecord = rupId ? this.rupRecords.get(String(rupId)) : null;
    // Compact labels such as Rp1,0M round away amounts needed by HPS guards.
    // Prefer the matching RUP's server value; retain the UI fallback otherwise.
    if (rupRecord && Number.isSafeInteger(rupRecord.totalBalance)
      && rupRecord.totalBalance > 0) {
      if (rupName && rupRecord.name.replace(/\s+/g, ' ').trim() !== rupName.replace(/\s+/g, ' ').trim()) {
        throw new Error('Nama RUP pada respons server berbeda dari fixture.');
      }
      pagu = rupRecord.totalBalance;
    }
    pagu ??= this.parseLargestRupiah(rowText);
    if (process.env.SPSE_RUP_EXACT_PAGU
      && pagu !== Number(process.env.SPSE_RUP_EXACT_PAGU)) {
      throw new Error(`Pagu RUP Rp${pagu} tidak sama dengan target Rp${process.env.SPSE_RUP_EXACT_PAGU}.`);
    }
    if (plannedHps !== undefined) validateHpsAgainstPagu({
      hps: plannedHps,
      pagu
    });
    if (beforeCreate) await beforeCreate();
    await target.getByRole('button', {
      name: 'Tambah',
      exact: true
    }).click();
    await page.getByTestId('choose-rup-submit').click();
    await page.getByRole('button', {
      name: 'Ya, Lanjut',
      exact: true
    }).click();
    await page.waitForURL(/\/spse\/paketnontender\/[^/?]+\/edit/, { timeout: 60000 });
    return {
      nama: rupName || rowText || 'Paket Non Tender',
      metodeLabel,
      pagu
    };
  }
}
