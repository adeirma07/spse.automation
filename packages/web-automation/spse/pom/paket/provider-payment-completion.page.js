import { captureGuideStep } from '../../utils/guide-capture.js';
import { assertPaymentNotificationMatches } from '../../utils/payment-notification.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class ProviderPaymentCompletionPage {
  constructor(page) {
    this.page = page;
  }

  async openStagingSellerPlatform(providerName = process.env.SPSE_PROVIDER_DISPLAY_NAME || process.env.SPSE_TENDER_PROVIDER_DISPLAY_NAME || '') {
    const access = this.page;
    if (new URL(access.url()).hostname !== 'pengadaan.eproc.dev') {
      throw new Error('Alur seller staging harus dimulai dari SPSE staging yang sudah login.');
    }
    await access.goto('https://account.eproc.dev/access-management', { waitUntil: 'domcontentloaded' });
    const withoutKey = access.getByRole('button', {
      name: 'Lanjutkan tanpa Security Key',
      exact: true
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!await withoutKey.waitFor({
        state: 'visible',
        timeout: attempt === 0 ? 10000 : 1500
      }).then(() => true).catch(() => false)) break;
      await access.waitForTimeout(1500);
      await withoutKey.click();
      if (await access.waitForURL('https://account.eproc.dev/access-management', {
        timeout: 15000,
        waitUntil: 'domcontentloaded'
      }).then(() => true).catch(() => false)) break;
    }
    await access.waitForURL('https://account.eproc.dev/access-management', {
      timeout: 30000,
      waitUntil: 'domcontentloaded'
    });
    const platformInput = access.getByPlaceholder('Pilih', { exact: true });
    const platform = access.getByRole('row').filter({
      has: access.getByRole('cell', {
        name: 'Sistem Manajemen Penyedia',
        exact: true
      }),
    });
    // A click on the initial SSR input can precede hydration. Reopen only
    // this read-only picker until the requested platform actually appears.
    for (let attempt = 0; attempt < 3; attempt++) {
      await platformInput.click();
      if (await platform.waitFor({
        state: 'visible',
        timeout: 5000
      }).then(() => true).catch(() => false)) break;
      const option = access.getByText('Sistem Manajemen Penyedia', { exact: true });
      if (await option.count() === 1 && await option.isVisible()) await option.click();
      if (await platform.isVisible()) break;
      await platformInput.press('Escape');
    }
    await platform.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (await platform.count() !== 1) throw new Error('Platform Sistem Manajemen Penyedia harus tepat satu.');
    await captureGuideStep(access, {
      instruction: 'Pilih Sistem Manajemen Penyedia untuk persetujuan pembayaran',
      target: platform,
      expected: 'Platform seller staging dipilih.'
    });
    await platform.getByRole('button', {
      name: 'Pilih',
      exact: true
    }).click();
    const next = access.getByRole('button', {
      name: 'Selanjutnya',
      exact: true
    }).or(access.getByRole('button', {
      name: 'Masuk',
      exact: true
    })).first();
    await next.waitFor({
      state: 'visible',
      timeout: 30000
    });
    const popup = access.context().waitForEvent('page', { timeout: 60000 }).catch(() => null);
    await next.click();
    const seller = await popup || access;
    await seller.waitForLoadState('domcontentloaded');
    const bypass = seller.getByRole('button', {
      name: 'Lanjutkan tanpa Security Key',
      exact: true
    }).or(seller.getByText(/Lanjutkan tanpa Security Key/i)).first();
    const roleTableBtn = seller.locator('button[id^="login-pesona-"]').first();
    const bell = seller.locator('div[type="button"][aria-haspopup="menu"]').filter({ has: seller.locator('svg path[d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"]'), }).first();
    const transaksiNav = seller.getByText('Transaksi', { exact: true }).first();
    const isSellerDashboard = () => {
      const parsed = new URL(seller.url());
      return parsed.hostname === 'seller.eproc.dev' && !parsed.pathname.startsWith('/auth/');
    };
    for (let attempt = 0; attempt < 8; attempt++) {
      if (isSellerDashboard()
        && (await bell.isVisible().catch(() => false) || await transaksiNav.isVisible().catch(() => false))) {
        break;
      }
      const state = await Promise.race([
        bell.waitFor({
          state: 'visible',
          timeout: 25000
        }).then(() => 'ready'),
        transaksiNav.waitFor({
          state: 'visible',
          timeout: 25000
        }).then(() => 'ready'),
        roleTableBtn.waitFor({
          state: 'visible',
          timeout: 25000
        }).then(() => 'role'),
        bypass.waitFor({
          state: 'visible',
          timeout: 25000
        }).then(() => 'bypass'),
      ]).catch(() => null);
      if (state === 'ready' && isSellerDashboard()) break;
      if (state === 'bypass' || await bypass.isVisible().catch(() => false)) {
        await seller.waitForTimeout(1500);
        await bypass.click().catch(() => null);
        await seller.waitForTimeout(2500);
        continue;
      }
      if (state === 'role' || await roleTableBtn.isVisible().catch(() => false)) {
        await seller.waitForTimeout(1500);
        const cleanName = String(providerName || '').trim();
        const desiredRows = cleanName
          ? seller.locator('tr')
            .filter({ has: seller.getByRole('cell', { name: new RegExp(`^${escapeRegExp(cleanName)}$`, 'i') }) })
            .filter({ hasText: /\bPenyedia\b|ADMIN COMPANY/i })
          : seller.locator('tr').filter({ hasText: /\bPenyedia\b|ADMIN COMPANY/i });
        await desiredRows.first().waitFor({
          state: 'visible',
          timeout: 25000
        });
        if (cleanName && await desiredRows.count() !== 1) {
          throw new Error(`Role seller "${cleanName}" harus tepat satu, aktual ${await desiredRows.count()}.`);
        }
        await desiredRows.first().getByRole('button', {
          name: 'Masuk',
          exact: true
        }).click();
        await Promise.race([
          bell.waitFor({
            state: 'visible',
            timeout: 25000
          }),
          transaksiNav.waitFor({
            state: 'visible',
            timeout: 25000
          }),
          bypass.waitFor({
            state: 'visible',
            timeout: 25000
          }),
        ]).catch(() => null);
        continue;
      }
      await seller.waitForTimeout(1500);
    }
    await seller.waitForURL(url => url.hostname === 'seller.eproc.dev' && !url.pathname.startsWith('/auth/'), {
      timeout: 60000,
      waitUntil: 'domcontentloaded'
    });
    await Promise.race([
      bell.waitFor({
        state: 'visible',
        timeout: 30000
      }),
      transaksiNav.waitFor({
        state: 'visible',
        timeout: 30000
      }),
    ]);
    this.page = seller;
    await captureGuideStep(seller, {
      instruction: 'Dashboard Manajemen Penyedia staging terbuka',
      action: 'Validasi',
      expected: 'Akun seller siap membuka notifikasi pembayaran paket yang sama.'
    });
    return seller;
  }

  async openNotifications() {
    if (!['seller-preproduction.eproc.dev', 'seller.eproc.dev'].includes(new URL(this.page.url()).hostname)) {
      throw new Error('Notifikasi pembayaran hanya diuji pada seller staging atau preproduction.');
    }
    const bell = this.page.locator('div[type="button"][aria-haspopup="menu"]').filter({ has: this.page.locator('svg path[d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"]'), });
    await bell.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Buka lonceng notifikasi Manajemen Penyedia',
      target: bell,
      expected: 'Daftar notifikasi pembayaran ditampilkan.',
    });
    await bell.click();
    await this.page.getByText('Notifikasi', { exact: true }).waitFor({
      state: 'visible',
      timeout: 30000
    });
  }

  async openPackagePaymentNotification(packageId, { fallbackIds = [], contractId = null } = {}) {
    const candidateIds = [packageId, ...fallbackIds, contractId].filter(Boolean);
    const idPattern = new RegExp(`(?:${candidateIds.join('|')})`, 'i');
    const notification = this.page.getByRole('button')
      .filter({ hasText: idPattern })
      .filter({ hasText: /Pembayaran di luar sistem.*telah diajukan/i });
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await this.page.reload({ waitUntil: 'domcontentloaded' });
      await this.openNotifications();
      if (await notification.first().waitFor({
        state: 'visible',
        timeout: 4000
      })
        .then(() => true).catch(() => false)) break;
    }
    if (await notification.count() >= 1) {
      const targetNotification = notification.first();
      const text = await targetNotification.innerText();
      const matched = candidateIds
        .map(id => {
          try {
            return assertPaymentNotificationMatches(id, text);
          } catch {
            return null;
          }
        })
        .find(Boolean) || assertPaymentNotificationMatches(packageId, text);
      await captureGuideStep(this.page, {
        instruction: `Buka notifikasi pembayaran untuk paket ${packageId}`,
        target: targetNotification,
        expected: 'Detail permintaan pembayaran paket baru ditampilkan.',
      });
      await targetNotification.click();
      await this.page.waitForLoadState('domcontentloaded');
      return {
        ...matched,
        packageId,
        rawText: matched.notificationText,
      };
    }
    if (contractId) {
      const targetUrl = new URL(`/payment/pos-approval/${contractId}`, this.page.url()).href;
      await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
      return {
        packageId,
        contractId,
        directNavigation: true,
      };
    }
    throw new Error(`Notifikasi pembayaran paket ${packageId} belum ditemukan secara unik.`);
  }

  async openSellerPlatform(providerName) {
    const profile = this.page.locator('a[href="https://akun-uat.eproc.dev/access-management"]')
      .filter({ hasText: providerName });
    let access;
    if (await profile.count() === 1) {
      await captureGuideStep(this.page, {
        instruction: `Buka profil penyedia ${providerName}`,
        target: profile,
        expected: 'Manajemen Akses akun penyedia terbuka.',
      });
      const accessPopup = this.page.waitForEvent('popup', { timeout: 15000 }).catch(() => null);
      await profile.click();
      access = await accessPopup || this.page;
      await access.waitForURL('https://akun-uat.eproc.dev/access-management', { timeout: 60000 });
    } else {
      const headerIdentity = this.page.locator('header, [role="banner"]').filter({ hasText: providerName }).first();
      if (!await headerIdentity.isVisible().catch(() => false)) {
        throw new Error('Profil penyedia harus tepat satu sebelum membuka Manajemen Akses.');
      }
      await captureGuideStep(this.page, {
        instruction: `Verifikasi identitas penyedia ${providerName} di header dan buka Manajemen Akses`,
        target: headerIdentity,
        expected: 'Manajemen Akses akun penyedia terbuka.',
      });
      access = this.page;
      await access.goto('https://akun-uat.eproc.dev/access-management', {
        waitUntil: 'domcontentloaded',
        timeout: 60000
      });
    }
    const row = access.getByRole('row').filter({
      has: access.getByRole('cell', {
        name: 'Sistem Manajemen Penyedia',
        exact: true
      }),
    });
    // The initial server-rendered input can precede React hydration.
    for (let attempt = 0; attempt < 3; attempt++) {
      await access.locator('input:visible').first().click();
      if (await row.waitFor({
        state: 'visible',
        timeout: 5000
      })
        .then(() => true).catch(() => false)) break;
    }
    await row.waitFor({
      state: 'visible',
      timeout: 15000
    });
    if (await row.count() !== 1) throw new Error('Platform Sistem Manajemen Penyedia harus tepat satu.');
    await captureGuideStep(access, {
      instruction: 'Pilih platform Sistem Manajemen Penyedia',
      target: row,
      expected: 'Platform Manajemen Penyedia terpilih.',
    });
    await row.getByRole('button', {
      name: 'Pilih',
      exact: true
    }).click();
    const next = access.getByRole('button', {
      name: 'Selanjutnya',
      exact: true
    }).or(access.getByRole('button', {
      name: 'Masuk',
      exact: true
    })).first();
    await next.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(access, {
      instruction: 'Klik Selanjutnya menuju Manajemen Penyedia Preproduction',
      target: next,
      expected: 'Halaman seller-preproduction.eproc.dev terbuka.',
    });
    const sellerPopup = access.waitForEvent('popup', { timeout: 15000 }).catch(() => null);
    await next.click();
    const seller = await sellerPopup || access;
    await seller.waitForURL(url => url.hostname === 'seller-preproduction.eproc.dev', { timeout: 60000 });
    this.page = seller;
    await seller.getByText('Kelola Penjualan', { exact: true }).waitFor({
      state: 'visible',
      timeout: 60000
    });
    await captureGuideStep(seller, {
      instruction: 'Verifikasi dashboard Manajemen Penyedia Preproduction',
      action: 'Validasi',
      expected: 'Dashboard seller tampil untuk akun penyedia pengujian.',
    });
    return {
      accessUrl: 'https://akun-uat.eproc.dev/access-management',
      sellerUrl: seller.url(),
    };
  }
}
