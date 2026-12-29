import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { FormPaketPage } from './form-paket.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { validateHpsAgainstPagu } from '../../utils/flow-integrity.js';
import {
  assessNonTenderCreateRoute,
  formatNonTenderRouteFailure,
} from '../../utils/non-tender-route-health.js';
import { usesNewSpseUi } from '../../utils/ui-mode.js';
import { dismissProviderRatingReminder } from '../../utils/provider-rating-reminder.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class NonTenderPage extends FormPaketPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    super(page);
  }

  getActivePage() {
    const pages = this.page.context().pages();
    for (let index = pages.length - 1; index >= 0; index--) {
      const candidate = pages[index];
      if (
        /\/spse\/paketnontender\/[^/?]+\/edit(?:\?|$)/.test(candidate.url())
        || candidate.url().includes('paketplctr')
        || candidate.url().includes('rencananontender')
        || candidate.url().includes('/spse/paketnontender')
        || candidate.url().includes('/spse/paket')
        || candidate.url().includes('/spse/home')
      ) {
        this.page = candidate;
        return candidate;
      }
    }
    return this.page;
  }

  async waitForRupTableReady({ requireRow = true } = {}) {
    const page = this.getActivePage();
    const processing = page.locator(
      '.dataTables_processing:visible, [id$="_processing"]:visible'
    ).first();
    if (await processing.isVisible({ timeout: 500 }).catch(() => false)) {
      await processing.waitFor({
        state: 'hidden',
        timeout: 30000
      });
    }
    if (requireRow) {
      await page.locator('table tbody tr').first().waitFor({
        state: 'visible',
        timeout: 30000,
      });
    }
  }

  parseLargestRupiah(text) {
    const values = [...text.matchAll(
      /Rp\.?\s*([\d.]+(?:,\d+)?)\s*(Jt|M)?/gi
    )].map((match) => {
      const value = Number(
        match[1].replace(/\./g, '').replace(',', '.')
      );
      const unit = match[2]?.toLowerCase();
      const multiplier = unit === 'm'
        ? 1_000_000_000
        : unit === 'jt'
          ? 1_000_000
          : 1;
      return value * multiplier;
    }).filter(Number.isFinite);
    return values.length > 0 ? Math.max(...values) : null;
  }

  async handleInaprocSsoIfNeeded(
    username,
    password,
    targetPage = null,
    {
      organization = 'DINAS PERHUBUNGAN',
      workUnit = null,
    } = {}
  ) {
    const page = targetPage || this.getActivePage();
    const organizationPattern = new RegExp(escapeRegExp(organization), 'i');
    for (let i = 0; i < 15; i++) {
      const url = page.url();
      if (url.includes('/spse/rencananontender') || url.includes('/spse/paketnontender/tambah')) {
        return;
      }

      if (process.env.SPSE_NO_RETRY === '1') {
        throw new Error('Route RUP dialihkan ke autentikasi; pemulihan SSO dinonaktifkan oleh SPSE_NO_RETRY.');
      }

      if (url.includes('accounts.inaproc.id') || url.includes('register-spa') || url.includes('/u/login')) {
        const user = username || process.env.SPSE_PPK_USERNAME;
        const pass = password || process.env.SPSE_PPK_PASSWORD;
        if (!user || !pass) {
          throw new Error('SPSE PPK credentials are required through arguments or environment variables.');
        }

        const emailInput = page.locator('input[name="email"], input[name="username"], input[placeholder*="namapengguna" i], input[type="email"]').first();
        if (await emailInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await emailInput.fill(user);
          await emailInput.dispatchEvent('input').catch(() => null);
          await emailInput.dispatchEvent('change').catch(() => null);
          await page.waitForTimeout(1000);
          const submitBtn = page.locator('#login-btn, button[type="submit"], button:has-text("Masuk"), button:has-text("Lanjut")').first();
          await submitBtn.click({ force: true });
          await page.waitForTimeout(2500);
        }

        const passInput = page.locator('input[name="password"], input[type="password"]').first();
        if (await passInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await passInput.fill(pass);
          await passInput.dispatchEvent('input').catch(() => null);
          await passInput.dispatchEvent('change').catch(() => null);
          await page.waitForTimeout(500);
          const passSubmit = page.locator('button[type="submit"], button:has-text("Lanjut")').first();
          await passSubmit.click({ force: true });
          await page.waitForTimeout(2500);
        }

        const bypassBtn = page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i });
        if (await bypassBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await bypassBtn.click({ force: true });
          await page.waitForTimeout(2000);
        }
      }

      if (url.includes('account.eproc.dev')) {
        const accessLink = page.getByRole('link', { name: 'Manajemen Akses' });
        if (await accessLink.isVisible({ timeout: 3000 }).catch(() => false)) {
          await accessLink.click();
          await page.waitForTimeout(1000);
        }

        const modal = page.locator('[role="dialog"]');
        if (await modal.isVisible({ timeout: 2000 }).catch(() => false)) {
          const spseModalBtn = modal.locator('tr').filter({ hasText: /SPSE Staging/i }).locator('button').first();
          if (await spseModalBtn.isVisible().catch(() => false)) {
            await spseModalBtn.click();
            await page.waitForTimeout(1500);
          }
        } else {
          const cirebonRow = page.locator('tr').filter({ hasText: /KOTA CIREBON/i }).first();
          if (!await cirebonRow.isVisible({ timeout: 2000 }).catch(() => false)) {
            const dropdown = page.locator('input[placeholder*="Pilih"], [role="combobox"]').first();
            if (await dropdown.isVisible({ timeout: 3000 }).catch(() => false)) {
              await dropdown.click();
              await page.waitForTimeout(1000);
              const spseModalBtn = page.locator('[role="dialog"]').locator('tr').filter({ hasText: /SPSE Staging/i }).locator('button').first();
              if (await spseModalBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
                await spseModalBtn.click();
                await page.waitForTimeout(1500);
              }
            }
          }
        }

        const cirebonRow = page.locator('tr').filter({ hasText: /KOTA CIREBON/i }).first();
        if (await cirebonRow.isVisible({ timeout: 5000 }).catch(() => false)) {
          await cirebonRow.click({ force: true });
          await page.waitForTimeout(1000);
          const selBtn = page.getByRole('button', {
            name: 'Selanjutnya',
            exact: true
          }).or(
            page.locator('button:has-text("Selanjutnya")')
          ).first();
          if (await selBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
            const popupPromise = page.context().waitForEvent('page', { timeout: 15000, }).catch(() => null);
            await selBtn.click({ force: true });
            const popup = await popupPromise;
            if (popup) {
              await popup.waitForLoadState('domcontentloaded').catch(() => null);
              this.page = popup;
              return this.handleInaprocSsoIfNeeded(
                username,
                password,
                popup,
                {
                  organization,
                  workUnit
                }
              );
            }
            await page.waitForTimeout(3000);
          }
        }
      }

      const bypassKey = page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i });
      if (await bypassKey.isVisible({ timeout: 3000 }).catch(() => false)) {
        await bypassKey.click({ force: true });
        await page.waitForTimeout(2000);
      }

      // Setelah memilih platform, UI terbaru menampilkan satu tahap tambahan
      // berisi daftar akses dan tombol Masuk sebelum halaman persona SPSE.
      let ppkAccessRow = page.locator('tr')
        .filter({ has: page.locator('td').filter({ hasText: organizationPattern, }), })
        .filter({ has: page.locator('td').filter({ hasText: /\bPPK\b/i, }), })
        .first();
      if (workUnit) {
        const workUnitPattern = new RegExp(
          `^\\s*${escapeRegExp(workUnit)}\\s*$`, 'i'
        );
        ppkAccessRow = page.locator('tr')
          .filter({ has: page.locator('td').filter({ hasText: organizationPattern, }), })
          .filter({ has: page.locator('td').filter({ hasText: /\bPPK\b/i, }), })
          .filter({ has: page.locator('td').filter({ hasText: workUnitPattern, }), })
          .first();
      }
      const enterAccessButton = ppkAccessRow.getByRole('button', {
        name: 'Masuk',
        exact: true,
      }).or(ppkAccessRow.getByRole('link', {
        name: 'Masuk',
        exact: true,
      })).first();
      if (await enterAccessButton.isVisible({ timeout: 3000 }).catch(() => false)) {
        await enterAccessButton.click({ force: true });
        await page.waitForLoadState('domcontentloaded').catch(() => null);
        await page.waitForTimeout(2000);
      }

      const roleButtons = page.locator('button[id^="login-pesona-"]');
      if (await roleButtons.first().isVisible({ timeout: 4000 }).catch(() => false)) {
        let desiredRows = page.locator('tr')
          .filter({ has: page.locator('td').filter({ hasText: organizationPattern, }), })
          .filter({ has: page.locator('td').filter({ hasText: /\bPPK\b/i, }), });
        if (workUnit) {
          const workUnitPattern = new RegExp(
            `^\\s*${escapeRegExp(workUnit)}\\s*$`, 'i'
          );
          desiredRows = desiredRows.filter({ has: page.locator('td').filter({ hasText: workUnitPattern, }), });
        }
        const matchingRows = await desiredRows.count();
        if (matchingRows !== 1) {
          throw new Error(
            `Role PPK untuk organisasi "${organization}" harus tepat satu, `
            + `aktual ${matchingRows}.`
          );
        }

        const roleButton = desiredRows.locator(
          'button[id^="login-pesona-"]'
        ).first();
        await roleButton.waitFor({
          state: 'visible',
          timeout: 10000
        });
        await roleButton.click({ force: true });
        await page.waitForTimeout(3000);
      }

      await page.waitForTimeout(1000);
    }
  }

  async navigateToBuatPaket(username, password, {
    retryAfterLogin = 0,
    baseUrl = null,
    organization = 'DINAS PERHUBUNGAN',
    workUnit = null,
  } = {}) {
    const page = this.getActivePage();
    await page.bringToFront().catch(() => null);
    await page.waitForLoadState('domcontentloaded').catch(() => null);

    const daftarPaketLink = page.getByRole('link', { name: /DAFTAR PAKET/i }).first();
    const nonTenderLink = page.getByRole('link', { name: 'Non Tender' }).first();
    const buatPaketLink = page.getByRole('link', { name: 'Buat Paket' }).first();

    await dismissProviderRatingReminder(page);

    // 1. Klik DAFTAR PAKET
    await daftarPaketLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(page, {
      instruction: 'Buka menu navigasi DAFTAR PAKET',
      target: daftarPaketLink,
      expected: 'Menu dropdown paket tampil.'
    });
    await dismissProviderRatingReminder(page, 1000);
    await daftarPaketLink.click();
    await page.waitForTimeout(1000);
    // 2. Klik Non Tender
    await nonTenderLink.waitFor({
      state: 'visible',
      timeout: 20000
    });
    await captureGuideStep(page, {
      instruction: 'Klik tab Non Tender',
      target: nonTenderLink,
      expected: 'Daftar paket Non Tender ditampilkan.'
    });
    await nonTenderLink.click();
    await page.waitForTimeout(1000);
    // 3. Klik Buat Paket
    await buatPaketLink.waitFor({
      state: 'visible',
      timeout: 20000
    });
    await captureGuideStep(page, {
      instruction: 'Klik Buat Paket',
      target: buatPaketLink,
      expected: 'Form pemilihan RUP terbuka.'
    });
    const createHref = await buatPaketLink.getAttribute('href');
    if (!createHref) {
      throw new Error('Link Buat Paket tidak memiliki tujuan route.');
    }
    const createUrl = new URL(createHref, page.url());
    if (!usesNewSpseUi()) createUrl.searchParams.set('legacy', 'true');
    const createResponses = [];
    const initialResponsePromise = usesNewSpseUi() ? Promise.resolve(null) : page.waitForResponse(response => {
      const responseUrl = new URL(response.url());
      return response.request().isNavigationRequest()
        && responseUrl.origin === createUrl.origin
        && responseUrl.pathname === createUrl.pathname;
    }, { timeout: 60000, }).catch(() => null);
    if (usesNewSpseUi()) {
      await buatPaketLink.click();
      await page.waitForURL(url => url.pathname === createUrl.pathname, { timeout: 60000 });
    } else {
      await page.goto(createUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }
    const initialResponse = await initialResponsePromise;
    if (initialResponse) {
      createResponses.push(assessNonTenderCreateRoute({
        status: initialResponse.status(),
        url: initialResponse.url(),
        headers: initialResponse.headers(),
      }));
    }

    let lastAssessment = createResponses.at(-1);
    for (let attempt = 2;
      lastAssessment?.retryable && process.env.SPSE_NO_RETRY !== '1' && attempt <= 3;
      attempt += 1) {
      await page.waitForTimeout((attempt - 1) * 1000);
      const response = await page.goto(createUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      }).catch(() => null);
      if (!response) {
        break;
      }
      lastAssessment = assessNonTenderCreateRoute({
        status: response.status(),
        url: response.url(),
        headers: response.headers(),
      });
      createResponses.push(lastAssessment);
    }
    if (lastAssessment && !lastAssessment.available) {
      throw new Error(
        'Route Buat Paket Non Tender tidak tersedia. '
        + formatNonTenderRouteFailure(createResponses)
      );
    }
    await page.waitForLoadState('domcontentloaded').catch(() => null);
    // 4. Handle re-authentication if intercepted by INAPROC/Pomerium
    await this.handleInaprocSsoIfNeeded(username, password, null, {
      organization,
      workUnit,
    });

    const activePage = this.getActivePage();
    let activeUrl = new URL(activePage.url());
    const expectedSpseUrl = new URL(baseUrl || activePage.url());
    if (activeUrl.hostname !== expectedSpseUrl.hostname) {
      await activePage.goto(expectedSpseUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      activeUrl = new URL(activePage.url());
      if (activeUrl.hostname !== expectedSpseUrl.hostname) {
        throw new Error(
          `Gagal mengoreksi redirect login ulang ke ${expectedSpseUrl.hostname}. `
          + `URL: ${activePage.url()}`
        );
      }
    }
    const formIsOpen = activeUrl.pathname.includes('/spse/rencananontender')
      || activeUrl.pathname.includes('/spse/paketnontender/tambah');
    if (!formIsOpen && process.env.SPSE_NO_RETRY !== '1' && retryAfterLogin < 2) {
      return this.navigateToBuatPaket(
        username,
        password,
        {
          retryAfterLogin: retryAfterLogin + 1,
          baseUrl: expectedSpseUrl.href,
          organization,
          workUnit,
        }
      );
    }
    if (!formIsOpen) {
      throw new Error(
        `Form Buat Paket tidak terbuka setelah login ulang. URL: ${activePage.url()}`
      );
    }
    return {
      route: createUrl.pathname,
      responses: createResponses,
    };
  }

  async selectSatkerAndMetode({
    tahun,
    satkerQuery,
    metodeLabel,
    jenisPengadaanLabel,
  }) {
    const page = this.getActivePage();
    const tahunSelect = page.locator('#tahun, select[name="tahun"]').first();
    const satkerSelect = page.locator(
      '#satker, #satkerId, select[name="satkerId"]'
    ).first();
    const metodeSelect = page.locator(
      '#metodepemilihan, #metodePemilihan, select[name="metodePemilihan"]'
    ).first();
    const jenisSelect = page.locator(
      '#jenisId, #jenisPengadaan, select[name="jenisId"], select[name="jenisPengadaan"]'
    ).first();

    let formReady = false;
    const formResponses = [];
    for (let attempt = 1; attempt <= (process.env.SPSE_NO_RETRY === '1' ? 1 : 3); attempt += 1) {
      const yearReady = await tahunSelect.isVisible({ timeout: 10000 }).catch(() => false);
      const satkerReady = await satkerSelect.isVisible({ timeout: 10000 }).catch(() => false);
      if (yearReady && satkerReady) {
        formReady = true;
        break;
      }
      if (process.env.SPSE_NO_RETRY !== '1' && attempt < 3) {
        const response = await page.reload({
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        }).catch(() => null);
        formResponses.push({
          attempt: attempt + 1,
          status: response?.status() || null,
          rayId: response?.headers()['cf-ray'] || null,
        });
      }
    }
    if (!formReady) {
      const failureHeading = await page.getByRole('heading').first()
        .textContent().catch(() => '');
      throw new Error(
        'Form filter RUP tidak termuat setelah 3 percobaan. '
        + `URL: ${page.url()}; heading: ${failureHeading?.trim() || '-'}; `
        + `response: ${JSON.stringify(formResponses)}`
      );
    }

    if (!usesNewSpseUi()) {
      // Legacy DataTables reloads can leave the document on an indefinite
      // spinner after selectOption. Resolve option values once, then use the
      // server's canonical filtered URL (the same contract captured in the
      // legacy UI evidence) so the table is rendered atomically.
      const satkerOption = satkerSelect.locator('option')
        .filter({ hasText: satkerQuery }).first();
      const satkerId = await satkerOption.getAttribute('value');
      const methodOption = metodeSelect.locator('option')
        .filter({ hasText: metodeLabel }).first();
      const methodId = await methodOption.getAttribute('value');
      const typeOption = jenisSelect.locator('option')
        .filter({ hasText: jenisPengadaanLabel }).first();
      const typeId = await typeOption.getAttribute('value');
      if (!satkerId || !methodId || !typeId) {
        throw new Error('Filter legacy tidak memiliki value server yang lengkap.');
      }
      const filteredUrl = new URL(page.url());
      filteredUrl.searchParams.set('tahun', tahun);
      filteredUrl.searchParams.set('satkerId', satkerId);
      filteredUrl.searchParams.set('metodePemilihan', methodId);
      filteredUrl.searchParams.set('jenisId', typeId);
      await page.goto(filteredUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await this.waitForRupTableReady({ requireRow: true });
      return;
    }

    if (tahun && usesNewSpseUi()
      && await tahunSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
      const currentYear = await tahunSelect.inputValue().catch(() => '');
      if (currentYear !== tahun) {
        await tahunSelect.selectOption(tahun);
      }
      const selectedYear = await tahunSelect.inputValue();
      if (selectedYear !== tahun) {
        throw new Error(
          `Tahun RUP gagal dipilih. Diharapkan ${tahun}, aktual ${selectedYear}.`
        );
      }
      await this.waitForRupTableReady({ requireRow: false });
    }

    await satkerSelect.locator('option').filter({ hasText: satkerQuery }).first().waitFor({
      state: 'attached',
      timeout: 30000
    });
    await captureGuideStep(page, {
      instruction: `Pilih Satuan Kerja ${satkerQuery}`,
      action: 'Pilih',
      target: satkerSelect,
      expected: 'RUP difilter untuk satuan kerja tersebut.'
    });
    await satkerSelect.selectOption(
      { label: satkerQuery }
    );
    await this.waitForRupTableReady();

    await metodeSelect.locator('option').filter({ hasText: metodeLabel }).first().waitFor({
      state: 'attached',
      timeout: 30000
    });
    await captureGuideStep(page, {
      instruction: `Pilih Metode Pemilihan ${metodeLabel}`,
      action: 'Pilih',
      target: metodeSelect,
      expected: 'Tabel hanya menampilkan RUP dengan metode yang sesuai.'
    });
    await metodeSelect.selectOption(
      { label: metodeLabel }
    );
    await this.waitForRupTableReady();

    if (jenisPengadaanLabel) {
      await jenisSelect.locator('option').filter({ hasText: jenisPengadaanLabel }).first().waitFor({
        state: 'attached',
        timeout: 10000
      });
      await captureGuideStep(page, {
        instruction: `Pilih Jenis Pengadaan ${jenisPengadaanLabel}`,
        action: 'Pilih',
        target: jenisSelect,
        expected: 'Jenis pengadaan paket terpilih.'
      });
      await jenisSelect.selectOption(
        { label: jenisPengadaanLabel }
      );
      await this.waitForRupTableReady();
    }

    await this.waitForRupTableReady();
  }

  async selectRencanaAndCreatePaket({
    rupName, rupId, rupIndex, rupPosition, metodeLabel, minimumPagu, plannedHps, beforeCreate
  }) {
    const page = this.getActivePage();

    const candidateRows = page.locator('table tbody tr').filter({
      has: page.locator(
        'input[type="checkbox"]:not([disabled]), .dt-checkboxes'
      )
    }).filter({ hasText: metodeLabel });

    await candidateRows.first().waitFor({
      state: 'visible',
      timeout: 30000
    }).catch(async () => {
      const visibleRows = await page.locator('table tbody tr')
        .allTextContents();
      throw new Error(
        `Tidak ada RUP dengan metode "${metodeLabel}". Baris yang tampil: ${visibleRows.join(' | ')}`
      );
    });

    let targetRow = candidateRows.first();
    let selectedPagu = null;
    if (rupId) {
      targetRow = candidateRows.filter({
        has: page.getByRole('cell', {
          name: String(rupId),
          exact: true
        })
      });
      if (await targetRow.count() !== 1) throw new Error(`RUP ${rupId} harus cocok tepat satu baris.`);
      if (rupName && !(await targetRow.innerText()).includes(rupName)) throw new Error(`Nama RUP ${rupId} tidak sesuai fixture.`);
    } else if (rupName) {
      targetRow = candidateRows.filter({ hasText: rupName }).first();
    } else if (minimumPagu) {
      const count = await candidateRows.count();
      for (let index = 0; index < count; index++) {
        const candidate = candidateRows.nth(index);
        const text = (await candidate.textContent()) || '';
        const pagu = this.parseLargestRupiah(text);
        if (pagu > minimumPagu) {
          targetRow = candidate;
          selectedPagu = pagu;
          break;
        }
      }
      if (selectedPagu === null) {
        throw new Error(
          `Tidak ada RUP dengan pagu di atas Rp${minimumPagu.toLocaleString('id-ID')}.`
        );
      }
    } else if (typeof (rupPosition ?? rupIndex) === 'number') {
      const configuredPosition = rupPosition ?? rupIndex;
      const count = await candidateRows.count();
      if (!Number.isInteger(configuredPosition)
        || configuredPosition < 1
        || configuredPosition > count) {
        throw new Error(
          `Urutan RUP ${configuredPosition} tidak tersedia; jumlah kandidat ${count}. `
          + 'Urutan RUP dimulai dari 1.'
        );
      }
      targetRow = candidateRows.nth(configuredPosition - 1);
    }

    await targetRow.waitFor({
      state: 'visible',
      timeout: 15000
    });
    const rowText = (await targetRow.textContent())?.replace(/\s+/g, ' ').trim();
    selectedPagu ??= this.parseLargestRupiah(rowText || '');
    if (plannedHps !== undefined) {
      validateHpsAgainstPagu({
        hps: plannedHps,
        pagu: selectedPagu
      });
    }
    const checkbox = targetRow.locator(
      'input[type="checkbox"]:not([disabled]), .dt-checkboxes'
    ).first();

    await captureGuideStep(page, {
      instruction: `Pilih checkbox RUP: ${rowText?.slice(0, 50)}...`,
      action: 'Pilih',
      target: checkbox,
      expected: 'RUP terpilih untuk dibuat menjadi paket.'
    });
    await checkbox.check({ force: true });
    if (!await checkbox.isChecked()) {
      throw new Error('Checkbox RUP belum terpilih setelah aksi check.');
    }

    const buatPaketActionBtn = page.locator(
      '#buatPaket, button:has-text("Buat Paket"), input[value*="Buat Paket"]'
    ).first();
    await buatPaketActionBtn.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (beforeCreate) await beforeCreate();
    await buatPaketActionBtn.click();
    await page.waitForLoadState('domcontentloaded').catch(() => null);
    if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
      const legacyEditUrl = new URL(page.url());
      legacyEditUrl.searchParams.set('legacy', 'true');
      await page.goto(legacyEditUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }

    return {
      nama: rupName || rowText || 'Paket Non Tender',
      metodeLabel,
      pagu: selectedPagu,
    };
  }
}

instrumentStepEvidence(NonTenderPage, {
  'selectSatkerAndMetode': 'Filter satker dan metode RUP',
  'selectRencanaAndCreatePaket': 'RUP terpilih dan draft paket terbentuk'
});
