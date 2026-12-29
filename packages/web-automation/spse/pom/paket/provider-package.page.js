import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { assertPackageIdentity } from '../../utils/flow-integrity.js';
import { expect } from '@playwright/test';

export function resolveProviderPackageLinkId(href, expectedId, baseUrl) {
  if (!href) throw new Error('Tautan paket penyedia tidak tersedia.');
  const url = new URL(href, baseUrl);
  if (url.origin !== new URL(baseUrl).origin
    || !(url.pathname.startsWith('/spse/nontender/')
      || (url.pathname === '/spse/nontenderbaru' && url.searchParams.get('daftar') === expectedId))) {
    throw new Error('Tautan paket penyedia bukan route Non Tender pada origin yang sama.');
  }
  // Registration actions must never be interpreted as package IDs.
  const candidates = [...url.pathname.split('/'), ...url.searchParams.values()];
  return assertPackageIdentity({
    expectedId,
    actualId: expectedId && candidates.includes(expectedId) ? expectedId : null,
  });
}

export class ProviderPackagePage {
  constructor(page) {
    this.page = page;
  }

  async waitForPackageTableReady(previousSignature = null) {
    const processing = this.page.locator(
      '.dataTables_processing:visible, [id$="_processing"]:visible'
    ).first();
    if (await processing.isVisible({ timeout: 1000 }).catch(() => false)) {
      await processing.waitFor({
        state: 'hidden',
        timeout: 30000
      });
    }

    await this.page.waitForFunction(({ previous }) => {
      const rows = Array.from(document.querySelectorAll('table tbody tr'));
      if (rows.length === 0) {
        return false;
      }
      const signature = rows.map((row) => (
        row.textContent || ''
      )).join('|').replace(/\s+/g, ' ').trim();
      return signature.length > 0 && (!previous || signature !== previous);
    }, { previous: previousSignature }, { timeout: 30000 });
  }

  async currentTableSignature() {
    return this.page.locator('table tbody tr').evaluateAll((rows) => (
      rows.map((row) => row.textContent || '').join('|')
        .replace(/\s+/g, ' ')
        .trim()
    ));
  }

  async openNonTenderPackage(manifest) {
    return this.openAvailableNonTenderPackage(manifest);
  }

  async openAvailableNonTenderPackage(manifest) {
    if (process.env.SPSE_UI_MODE === 'new') {
      await this.page.goto(new URL('/spse/home', this.page.url()).href, { waitUntil: 'domcontentloaded' });
      await this.page.getByRole('link', {
        name: 'Paket Baru',
        exact: true
      }).waitFor({
        state: 'visible',
        timeout: 30000
      });
    }
    const packageMenu = this.page.getByRole('link', { name: /DAFTAR PAKET|PAKET BARU/i, }).first();
    await captureGuideStep(this.page, {
      instruction: 'Klik DAFTAR PAKET atau PAKET BARU',
      target: packageMenu,
      expected: 'Daftar paket yang tersedia bagi Penyedia terbuka.',
    });
    await this.openNonTenderList(packageMenu);
    return this.openPackageFromCurrentList(manifest, { expected: 'Detail dan Pakta Integritas paket ditampilkan.', });
  }

  async openAcceptedNonTenderPackageFromHome(manifest) {
    if (process.env.SPSE_UI_MODE === 'new') {
      await this.page.goto(new URL('/spse/home', this.page.url()).href, { waitUntil: 'domcontentloaded' });
      await this.page.getByRole('navigation', { name: 'Menu utama' }).waitFor({
        state: 'visible',
        timeout: 30000
      });
    }
    const homeMenu = this.page.getByRole('link', { name: /^Beranda$/i, }).first();
    await captureGuideStep(this.page, {
      instruction: 'Klik BERANDA untuk membuka paket yang telah diikuti',
      target: homeMenu,
      expected: 'Beranda dan daftar paket yang diikuti Penyedia terbuka.',
    });
    await this.openNonTenderList(homeMenu);
    return this.openPackageFromCurrentList(manifest, { expected: 'Detail paket yang telah diikuti Penyedia ditampilkan.', });
  }

  async openNonTenderList(menuLink) {
    const menuHref = await menuLink.getAttribute('href');
    const targetUrl = menuHref ? new URL(menuHref, this.page.url()) : null;
    const isHomeMenu = targetUrl?.pathname === '/spse/home';
    const currentUrl = new URL(this.page.url());

    if (isHomeMenu) {
      // The sidebar link can retain a q= filter or route back to Paket Baru.
      // Keep provider-followed packages on the actual Beranda route.
      if (currentUrl.pathname !== '/spse/home' || currentUrl.searchParams.has('q')) {
        await this.page.goto(new URL('/spse/home', currentUrl.origin).href, { waitUntil: 'domcontentloaded' });
      }
    } else if (targetUrl && currentUrl.pathname !== targetUrl.pathname) {
      await menuLink.click();
      await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    }

    if (process.env.SPSE_UI_MODE === 'new') {
      const buttonTab = this.page.getByRole('main').getByRole('button', {
        name: 'Non Tender',
        exact: true
      });
      const linkTab = this.page.getByRole('main').getByRole('link', {
        name: 'Non Tender',
        exact: true
      });
      await buttonTab.or(linkTab).waitFor({
        state: 'visible',
        timeout: 30000
      });
      if (await buttonTab.isVisible()) {
        const readyTab = this.page.getByTestId(
          isHomeMenu ? 'paket-saya-jenis-tab-nontender' : 'paket-baru-jenis-tab-nontender'
        );
        await readyTab.waitFor({
          state: 'visible',
          timeout: 60000
        });
        await readyTab.click();
        await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
          isHomeMenu ? 'Status Paket Yang Anda Ikuti' : 'Paket Untuk Anda',
          { timeout: 30000 }
        );
        if (isHomeMenu && new URL(this.page.url()).pathname !== '/spse/home') {
          throw new Error(
            'Tab Non Tender tidak tetap di Beranda; hentikan agar Paket Baru tidak dianggap paket yang telah diikuti.'
          );
        }
        return;
      }
      const tab = this.page.getByRole('main').getByRole('link', {
        name: 'Non Tender',
        exact: true
      });
      await tab.waitFor({
        state: 'visible',
        timeout: 30000
      });
      const href = await tab.getAttribute('href');
      const url = new URL(href, this.page.url());
      if (url.origin !== new URL(this.page.url()).origin
        || !/\/spse\/(nontenderbaru|nontender)/.test(url.pathname)) {
        throw new Error('Tujuan tab Non Tender penyedia tidak valid.');
      }
      await this.page.goto(url.href, { waitUntil: 'domcontentloaded' });
      if (isHomeMenu && new URL(this.page.url()).pathname !== '/spse/home') {
        throw new Error(
          'Tautan Non Tender meninggalkan Beranda; hentikan agar daftar Paket Baru tidak dipakai sebagai validasi penerimaan.'
        );
      }
      await this.page.getByRole('textbox', { name: /Cari kode.*atau nama paket/i }).waitFor({
        state: 'visible',
        timeout: 30000
      });
      return;
    }

    const nonTenderTab = this.page.getByRole('link', {
      name: 'Non Tender',
      exact: true,
    }).or(this.page.getByText('Non Tender', { exact: true })).first();
    await captureGuideStep(this.page, {
      instruction: 'Pilih tab Non Tender',
      target: nonTenderTab,
      expected: 'Tabel paket Non Tender ditampilkan.',
    });
    await nonTenderTab.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    await this.waitForPackageTableReady();
  }

  async openPackageFromCurrentList(manifest, { expected }) {
    if (process.env.SPSE_UI_MODE === 'new') {
      const search = this.page.getByRole('textbox', { name: /Cari kode.*atau nama paket/i });
      const link = this.page.getByRole('main').getByRole('link', {
        name: manifest.packageName,
        exact: true
      });
      const resetSearch = async () => {
        const reset = this.page.getByRole('button', {
          name: 'Reset',
          exact: true
        });
        if (await reset.isVisible().catch(() => false)) {
          await reset.click();
          await expect(search).toHaveValue('', { timeout: 10000 });
        }
      };
      // The new provider list can classify an ULID-like package ID as a
      // tender-code filter. Search the exact package name first so Non Tender
      // results are not accidentally narrowed to an unrelated tender field.
      // Clear a query carried across the home/menu route before each attempt.
      await resetSearch();
      await search.fill(manifest.packageName);
      await search.press('Enter');
      let found = await link.isVisible({ timeout: 10000 }).catch(() => false);
      if (!found && manifest.procurementPackageId
        && manifest.procurementPackageId !== manifest.packageName) {
        await resetSearch();
        await search.fill(manifest.procurementPackageId);
        await search.press('Enter');
        found = await link.isVisible({ timeout: 10000 }).catch(() => false);
      }
      if (!found) {
        throw new Error(
          `Paket ${manifest.packageName} tidak ditemukan pada daftar Non Tender Penyedia setelah pencarian nama paket dan ID.`
        );
      }
      const href = await link.getAttribute('href');
      this.activePackageId = resolveProviderPackageLinkId(href, manifest.procurementPackageId, this.page.url());
      await link.click();
      await this.page.waitForLoadState('domcontentloaded');
      return this.activePackageId;
    }
    const search = this.page.locator(
      'input[type="search"], input[placeholder*="Cari" i]'
    ).first();
    if (await search.isVisible({ timeout: 5000 }).catch(() => false)) {
      await search.fill(manifest.procurementPackageId || manifest.packageName);
      await this.packageRowsMatching(manifest).first().waitFor({
        state: 'visible',
        timeout: 30000,
      });
    }

    const packageRow = await this.findPackageRowAcrossPages(manifest);
    const packageLink = packageRow.locator(
      'a[href*="/spse/nontender/"]'
    ).filter({ hasText: manifest.packageName }).or(
      packageRow.locator('a[href*="/spse/nontender/"]')
    ).first();
    await packageLink.waitFor({
      state: 'visible',
      timeout: 10000
    });
    const packageHref = await packageLink.getAttribute('href');
    this.activePackageId = resolveProviderPackageLinkId(
      packageHref, manifest.procurementPackageId, this.page.url()
    );
    if (!this.activePackageId) {
      throw new Error(
        `ID pengadaan paket ${manifest.packageName} tidak ditemukan pada link Penyedia.`
      );
    }
    await captureGuideStep(this.page, {
      instruction: `Buka paket ${manifest.packageName}`,
      target: packageLink,
      expected,
    });
    await packageLink.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);
    return this.activePackageId;
  }

  async findPackageRowAcrossPages(manifest) {
    for (let pageNumber = 1; pageNumber <= 10; pageNumber++) {
      const packageRow = this.packageRowsMatching(manifest).first();
      if (await packageRow.isVisible({ timeout: 2000 }).catch(() => false)) {
        return packageRow;
      }

      const nextPage = this.page.getByRole('link', { name: /^(?:›|>|Next|Berikut)$/i, }).or(this.page.locator(
        'a[aria-label*="Next" i], .pagination a:has-text("›")'
      )).last();
      if (!await nextPage.isVisible({ timeout: 2000 }).catch(() => false)) {
        break;
      }
      const disabled = await nextPage.getAttribute('class');
      if (/disabled/i.test(disabled || '')) {
        break;
      }
      const previousSignature = await this.currentTableSignature();
      await nextPage.click();
      await this.waitForPackageTableReady(previousSignature);
    }
    throw new Error(
      `Paket ${manifest.packageName} tidak ditemukan pada daftar Non Tender Penyedia.`
    );
  }

  packageRowsMatching(manifest) {
    const rows = this.page.locator('table tbody tr');
    const packageMarker = manifest.procurementPackageId || manifest.packageId;
    return rows.filter({ hasText: manifest.packageName }).or(
      rows.filter({ hasText: packageMarker })
    );
  }

  async acceptPackage() {
    if (process.env.SPSE_UI_MODE === 'new') {
      await this.page.getByRole('dialog', { name: 'Pendaftaran Paket' })
        .getByRole('checkbox', { name: /Saya telah membaca dan menyetujui Pakta Integritas/i }).check();
    }
    const acceptButton = this.page.getByRole('button', { name: /Setuju\s*&\s*(?:Ikut|Terima) Paket/i, }).or(this.page.getByRole('link', { name: /Setuju\s*&\s*(?:Ikut|Terima) Paket/i, })).first();
    await acceptButton.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik Setuju & Ikut Paket',
      target: acceptButton,
      expected: 'Penyedia menyetujui Pakta Integritas dan menerima paket.',
    });
    await acceptButton.click();
    if (process.env.SPSE_UI_MODE === 'new') {
      await expect(this.page.getByRole('dialog', { name: 'Pendaftaran Paket' })).toBeHidden({ timeout: 30000 });
    }
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);

    const bodyText = (await this.page.locator('body').innerText()).replace(/\s+/g, ' ');
    if (!/berhasil|telah mengikuti|paket diikuti|paket yang anda ikuti/i.test(bodyText)) {
      const buttonStillVisible = await acceptButton.isVisible().catch(() => false);
      if (buttonStillVisible) {
        throw new Error('Paket belum berhasil diterima oleh Penyedia.');
      }
    }
  }

  async hasPendingAcceptanceAction() {
    const acceptButton = this.page.getByRole('button', { name: /Setuju\s*&\s*(?:Ikut|Terima) Paket/i }).or(this.page.getByRole('link', { name: /Setuju\s*&\s*(?:Ikut|Terima) Paket/i })).first();
    return acceptButton.waitFor({
      state: 'visible',
      timeout: 30000,
    })
      .then(() => true)
      .catch(() => false);
  }

  async verifyPackageOnHome(manifest) {
    if (process.env.SPSE_UI_MODE === 'new') {
      await this.page.goto(new URL('/spse/home', this.page.url()).href, { waitUntil: 'domcontentloaded' });
      await this.page.getByRole('navigation', { name: 'Menu utama' }).waitFor({
        state: 'visible',
        timeout: 30000
      });
      const home = this.page.getByRole('navigation', { name: 'Menu utama' })
        .getByRole('link', {
          name: 'Beranda',
          exact: true
        });
      await this.openNonTenderList(home);
      const search = this.page.getByRole('textbox', { name: /Cari kode.*atau nama paket/i });
      await search.fill(manifest.procurementPackageId);
      await search.press('Enter');
      await this.page.getByRole('main').getByRole('link', {
        name: manifest.packageName,
        exact: true,
      }).waitFor({
        state: 'visible',
        timeout: 30000
      });
      return;
    }
    const homeLink = this.page.getByRole('link', {
      name: 'BERANDA',
      exact: true,
    }).first();
    await captureGuideStep(this.page, {
      instruction: 'Kembali ke Beranda setelah menerima paket',
      target: homeLink,
      expected: 'Beranda Penyedia dan daftar Paket Untuk Anda ditampilkan.',
    });
    await homeLink.click();
    await this.page.waitForLoadState('domcontentloaded').catch(() => null);

    const nonTenderTab = this.page.getByRole('link', {
      name: 'Non Tender',
      exact: true,
    }).or(this.page.getByText('Non Tender', { exact: true })).first();
    if (await nonTenderTab.isVisible({ timeout: 5000 }).catch(() => false)) {
      await nonTenderTab.click();
    }

    const search = this.page.locator(
      'input[type="search"], input[placeholder*="Cari" i]'
    ).first();
    if (await search.isVisible({ timeout: 5000 }).catch(() => false)) {
      const previousSignature = await this.currentTableSignature();
      await search.fill(manifest.procurementPackageId || manifest.packageName);
      await this.waitForPackageTableReady(previousSignature).catch(async () => {
        await this.packageRowsMatching(manifest).first().waitFor({
          state: 'visible',
          timeout: 30000,
        });
      });
    }

    const packageEntry = await this.findPackageRowAcrossPages(manifest);
    await captureGuideStep(this.page, {
      instruction: 'Pastikan paket yang disetujui muncul di Beranda',
      action: 'Validasi',
      target: packageEntry,
      expected: 'Paket tercantum pada daftar Non Tender di Beranda Penyedia.',
    });
    return true;
  }
}

instrumentStepEvidence(ProviderPackagePage, {
  'openAvailableNonTenderPackage': 'Paket tersedia untuk penyedia yang sesuai',
  'acceptPackage': 'Pakta Integritas penyedia disetujui',
  'verifyPackageOnHome': 'Paket diterima terverifikasi di beranda penyedia'
});
