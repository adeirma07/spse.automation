import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { alignTenderScheduleClock } from './schedule-clock.js';

const compact = value => String(value || '').replace(/\s+/g, ' ').trim();

export function resolveTenderRegistrationUrl(href, baseUrl, tenderId) {
  if (!href) throw new Error('Tautan pendaftaran Tender tidak tersedia.');
  const url = new URL(href, baseUrl);
  if (url.origin !== new URL(baseUrl).origin
    || url.pathname !== '/spse/lelang_baru'
    || url.searchParams.get('daftar') !== String(tenderId)) {
    throw new Error(`Tautan pendaftaran bukan untuk Tender yang diminta: ${url.pathname}${url.search}`);
  }
  return url.href;
}

export function assertTenderRegistrationDetails(text, state, scenario) {
  const value = compact(text);
  const expected = [
    state.tenderId,
    state.packageName,
    String(state.rupId),
    state.rupName,
    scenario.rupWorkUnit,
    'Pakta Integritas',
    'Saya telah membaca dan menyetujui Pakta Integritas di atas',
  ].filter(Boolean);
  const missing = expected.filter(item => !value.includes(compact(item)));
  if (missing.length) throw new Error(`Modal pendaftaran Tender tidak cocok; data tidak lengkap: ${missing.join(', ')}.`);
  return true;
}

export function assertTenderRegistrationAllowed(text) {
  const value = compact(text);
  if (/anda belum dapat mengikuti tender baru|tagihan pnbp yang belum diselesaikan/i.test(value)) {
    throw new Error(`Pendaftaran Tender diblokir tagihan PNBP: ${value.slice(-1200)}`);
  }
  if (/gagal|tidak dapat|belum dapat mengikuti|blacklist|daftar hitam|error/i.test(value)) {
    throw new Error(`Pendaftaran Tender tidak berhasil: ${value.slice(-1200)}`);
  }
  return true;
}

export class TenderProviderRegistrationPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async openAvailableTender() {
    const menu = this.page.getByRole('link', {
      name: 'Paket Baru',
      exact: true
    });
    await expect(menu).toBeVisible({ timeout: 30000 });
    await menu.click();
    const tenderTab = this.page.getByTestId('paket-baru-jenis-tab-tender');
    await expect(tenderTab).toBeVisible({ timeout: 60000 });
    if (await tenderTab.getAttribute('aria-selected') !== 'true') await tenderTab.click();

    const search = this.page.getByPlaceholder('Cari kode tender atau nama paket', { exact: true });
    await expect(search).toBeVisible({ timeout: 30000 });
    await search.fill(this.state.tenderId);
    await search.press('Enter');
    const packageLink = this.state.tenderId
      ? this.page.locator(
        `a[data-testid="paket-baru-nama-link-${this.state.tenderId}"], `
        + `a[href*="daftar=${this.state.tenderId}"]`
      ).first()
      : this.page.getByRole('link', {
        name: this.state.packageName,
        exact: true,
      });
    await expect(packageLink).toBeVisible({ timeout: 30000 });
    const href = await packageLink.getAttribute('href');
    const registrationUrl = resolveTenderRegistrationUrl(href, this.state.baseUrl, this.state.tenderId);
    await packageLink.click();
    const regModalHeading = this.page.getByText('Pendaftaran Tender', { exact: true });
    const pnbpBlockedHeading = this.page.getByText('Anda Belum Dapat Mengikuti Tender Baru', { exact: true });
    await expect(regModalHeading.or(pnbpBlockedHeading)).toBeVisible({ timeout: 30000 });
    assertTenderRegistrationAllowed(await this.page.locator('body').innerText());
    await expect(regModalHeading).toBeVisible({ timeout: 5000 });
    return registrationUrl;
  }

  async register(beforeMutation = async () => {}) {
    const body = this.page.locator('body');
    const signedInText = compact(await body.innerText());
    if (signedInText.includes(this.state.tenderId) && signedInText.includes(this.state.packageName)) {
      return {
        registered: true,
        alreadyRegistered: true,
        packageId: this.state.packageId,
        tenderId: this.state.tenderId,
        verifiedAfterReload: true,
        evidenceText: signedInText.slice(-1200),
      };
    }
    const registrationSchedule = this.scenario.packageData?.preparation?.schedule;
    if (registrationSchedule?.trainingSessionId) {
      await alignTenderScheduleClock(this.page, registrationSchedule, {
        scheduleKey: 'registration',
        fallbackIndex: 1,
        offsetMinutes: 15,
        upperBoundEnd: true,
        returnUrl: new URL('/spse/home', this.state.baseUrl).href,
        missingMessage: 'Jadwal pendaftaran Tender belum tersedia.',
        unavailableMessage: 'Jam kelas QA tidak dapat diverifikasi saat pendaftaran Tender.',
        notReachedMessage: 'Jam kelas QA belum berada di dalam jendela Pendaftaran/Pengumuman Tender.',
      });
    }
    const registrationUrl = await this.openAvailableTender();
    await expect.poll(async () => compact(await body.innerText()), { timeout: 30000 })
      .toContain(this.scenario.rupWorkUnit);
    const modalText = await body.innerText();
    assertTenderRegistrationDetails(modalText, this.state, this.scenario);

    const approvalFile = process.env.SPSE_TENDER_REGISTRATION_APPROVAL_FILE;
    if (approvalFile) {
      const expected = {
        packageId: this.state.packageId,
        tenderId: this.state.tenderId,
        accounts: this.scenario.providerAccounts.map(provider => provider.username),
      };
      fs.mkdirSync(path.dirname(approvalFile), { recursive: true });
      if (!fs.existsSync(approvalFile)) {
        await this.page.screenshot({
          path: `${approvalFile}.png`,
          fullPage: false,
          timeout: 60000
        });
      }
      fs.writeFileSync(`${approvalFile}.pending.json`, JSON.stringify(expected, null, 2));
      await expect.poll(() => {
        try {
          const approval = JSON.parse(fs.readFileSync(approvalFile, 'utf8'));
          return approval.approved === true
            && approval.packageId === expected.packageId
            && approval.tenderId === expected.tenderId
            && JSON.stringify(approval.accounts) === JSON.stringify(expected.accounts);
        } catch { return false; }
      }, {
        timeout: 600000,
        message: 'Menunggu persetujuan Pakta Integritas untuk paket QA ini.'
      }).toBe(true);
    }

    const consent = this.page.locator('input[name="setuju"]');
    await expect(consent).toBeVisible();
    const consentLabel = this.page.locator('label').filter({ hasText: 'Saya telah membaca dan menyetujui Pakta Integritas di atas', });
    await expect(consentLabel).toBeVisible();
    if (!await consent.isChecked()) await consent.check();

    const submit = this.page.getByRole('button', {
      name: 'Setuju & Ikut Tender',
      exact: true,
    });
    await expect(submit).toBeEnabled();
    await beforeMutation();
    await submit.click();
    await expect(this.page.getByText('Pendaftaran Tender', { exact: true })).toBeHidden({ timeout: 60000 });

    const responseText = compact(await body.innerText());
    assertTenderRegistrationAllowed(responseText);
    await this.page.goto(new URL('/spse/home', this.state.baseUrl).href, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText(this.state.tenderId, { timeout: 30000 });
    const confirmationText = compact(await this.page.locator('body').innerText());
    if (!confirmationText.includes(this.state.packageName)) {
      throw new Error(`ID Tender muncul di Beranda tetapi nama paket tidak cocok: ${confirmationText.slice(-1200)}`);
    }
    return {
      registered: true,
      alreadyRegistered: false,
      registrationUrl,
      packageId: this.state.packageId,
      tenderId: this.state.tenderId,
      provider: await this.page.locator('a[href*="access-management"]').first().innerText().catch(() => ''),
      verifiedAfterReload: true,
      confirmationText: confirmationText.slice(-1200),
    };
  }
}
