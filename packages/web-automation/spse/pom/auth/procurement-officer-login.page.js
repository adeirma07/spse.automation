import { PokjaLoginPage } from './pokja-login.page.js';
import {
  assertPpIdentity,
  ensurePpStagingLanding,
} from '../../utils/pp-workflow.js';

const normalize = value => String(value || '').trim().replace(/\s+/g, ' ');

export class ProcurementOfficerLoginPage extends PokjaLoginPage {
  constructor(page, actor) {
    super(page);
    this.actor = actor;
  }

  get actorLabel() {
    return 'Pejabat Pengadaan';
  }

  async login(actor, baseUrl) {
    this.actor = actor;
    let activePage;
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        activePage = await super.login(actor, baseUrl);
        break;
      } catch (error) {
        lastError = error;
        const timeoutPage = this.page.getByRole(
          'heading', { name: /Waktu Tunggu Habis/i, }
        );
        if (attempt === 3
          || !await timeoutPage.isVisible({ timeout: 2000 }).catch(() => false)) {
          throw error;
        }
        await this.page.waitForTimeout(1000 * attempt);
        await this.page.goto(baseUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
      }
    }
    if (!activePage) throw lastError;
    await ensurePpStagingLanding(activePage);
    await this.assertAuthenticatedIdentity(activePage);
    this.page = activePage;
    return activePage;
  }

  async selectSpseAccessIfNeeded(page) {
    const accessLink = page.getByRole('link', { name: 'Manajemen Akses' });
    if (!await accessLink.isVisible({ timeout: 5000 }).catch(() => false)) {
      return page;
    }

    await accessLink.click();
    const directRow = page.getByRole('row', { name: /SPSE Staging.*Pilih/i });
    if (await directRow.isVisible({ timeout: 5000 }).catch(() => false)) {
      await directRow.getByRole('button', { name: 'Pilih' }).click();
    } else {
      const chooser = page.getByRole('button', {
        name: 'Pilih',
        exact: true
      })
        .or(page.getByText('Pilih', { exact: true })).first();
      await chooser.click();
      const dialog = page.getByRole('dialog');
      const stagingRow = dialog.getByRole('row', { name: /SPSE Staging.*Pilih/i, });
      await stagingRow.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await stagingRow.getByRole('button', { name: 'Pilih' }).click();
    }

    const nextButton = page.getByRole('button', {
      name: 'Selanjutnya',
      exact: true,
    });
    const popupPromise = page.waitForEvent('popup', { timeout: 15000 })
      .catch(() => null);
    await nextButton.click();
    const popup = await popupPromise;
    const activePage = popup || page;
    await activePage.waitForLoadState('domcontentloaded').catch(() => null);
    return activePage;
  }

  async selectPokjaRole(page) {
    await this.bypassSecurityKey(page);
    if (await this.isAuthenticated(page, 3000)) return;

    const expected = this.actor;
    const roleButtons = page.locator('button[id^="login-pesona-"]');
    await roleButtons.first().waitFor({
      state: 'visible',
      timeout: 45000,
    });
    const matches = [];
    for (let index = 0; index < await roleButtons.count(); index += 1) {
      const button = roleButtons.nth(index);
      const row = button.locator('xpath=ancestor::tr[1]');
      const rowText = normalize(await row.innerText().catch(() => ''));
      const lower = rowText.toLowerCase();
      const cells = await row.locator('td').allInnerTexts();
      const hasExactPpRole = cells.some(cell => normalize(cell).toLowerCase() === 'pp');
      if (hasExactPpRole
        && lower.includes(expected.organization.toLowerCase())
        && lower.includes(expected.workUnit.toLowerCase())) {
        matches.push(button);
      }
    }
    if (matches.length !== 1) {
      throw new Error(
        `Role PP exact harus unik; ditemukan ${matches.length} kandidat.`
      );
    }
    await matches[0].click();
    await page.waitForLoadState('domcontentloaded').catch(() => null);
  }

  async isAuthenticated(page, timeout = 30000) {
    const navigation = page.getByRole('link', { name: /DAFTAR PAKET/i }).first();
    if (!await navigation.isVisible({ timeout }).catch(() => false)) {
      return false;
    }
    return this.readAndValidateIdentity(page).then(() => true).catch(() => false);
  }

  async readAndValidateIdentity(page) {
    const identity = page.locator(
      'a[href="https://account.eproc.dev/access-management"]'
    );
    if (await identity.count() !== 1) {
      throw new Error('Header identitas PP tidak unik atau tidak tersedia.');
    }
    return assertPpIdentity(await identity.innerText(), this.actor);
  }

  async assertAuthenticatedIdentity(page = this.page) {
    return this.readAndValidateIdentity(page);
  }
}
