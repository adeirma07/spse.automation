import { instrumentStepEvidence } from '../../utils/step-evidence.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { expect } from '@playwright/test';
import { FormPaketPage } from './form-paket.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { assertPackageIdentity } from '../../utils/flow-integrity.js';
import { usesNewSpseUi } from '../../utils/ui-mode.js';

export class UkpbjApprovalPage extends FormPaketPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    super(page);
  }

  async selectOptionMatching(select, pattern, label) {
    const match = await select.locator('option').evaluateAll(
      (options, source) => {
        const expression = new RegExp(source, 'i');
        const option = options.find((candidate) => expression.test(
          (candidate.textContent || '').trim()
        ));
        return option ? {
          value: option.value,
          text: (option.textContent || '').trim(),
        } : null;
      },
      pattern.source
    );
    if (!match) {
      throw new Error(`Pilihan ${label} tidak tersedia.`);
    }
    await select.selectOption(match.value);
    const selected = (await select.locator('option:checked').textContent())
      ?.trim();
    if (selected !== match.text) {
      throw new Error(
        `${label} gagal dipilih. Diharapkan "${match.text}", aktual "${selected}".`
      );
    }
    return match;
  }

  async handleInaprocSsoIfNeeded() {
    const page = this.getActivePage();
    for (let i = 0; i < 15; i++) {
      const url = page.url();
      if (url.includes('/spse/paketnontender/') && (url.includes('edit') || url.includes('form') || url.includes('dokumen') || url.includes('tambah'))) {
        return;
      }

      if (url.includes('accounts.inaproc.id') || url.includes('register-spa') || url.includes('/u/login')) {
        const email = process.env.SPSE_UKPBJ_USERNAME;
        const password = process.env.SPSE_UKPBJ_PASSWORD;
        if (!email || !password) {
          throw new Error('SPSE UKPBJ credentials are required through environment variables.');
        }

        const emailInput = page.locator('input[name="email"], input[name="username"], input[placeholder*="namapengguna" i], input[type="email"]').first();
        if (await emailInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await emailInput.fill(email);
          await emailInput.dispatchEvent('input').catch(() => null);
          await emailInput.dispatchEvent('change').catch(() => null);
          await page.waitForTimeout(1000);
          const submitBtn = page.locator('#login-btn, button[type="submit"], button:has-text("Masuk"), button:has-text("Lanjut")').first();
          await submitBtn.click({ force: true });
          await page.waitForTimeout(2500);
        }

        const passInput = page.locator('input[name="password"], input[type="password"]').first();
        if (await passInput.isVisible({ timeout: 3000 }).catch(() => false)) {
          await passInput.fill(password);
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

        // 1. If modal dialog is open, click Pilih on SPSE Staging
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

        // 2. Click KOTA CIREBON row or Aktif button
        const cirebonRow = page.locator('tr').filter({ hasText: /KOTA CIREBON/i }).first();
        if (await cirebonRow.isVisible({ timeout: 5000 }).catch(() => false)) {
          const aktifBtn = cirebonRow.locator('button, a, span').filter({ hasText: /Aktif|Pilih|Masuk/i }).first();
          if (await aktifBtn.isVisible().catch(() => false)) {
            await aktifBtn.click();
          } else {
            await cirebonRow.click();
          }
          await page.waitForTimeout(3000);
        }
      }

      const bypassKey = page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i });
      if (await bypassKey.isVisible({ timeout: 3000 }).catch(() => false)) {
        await bypassKey.click({ force: true });
        await page.waitForTimeout(2000);
      }

      const roleBtn = page.locator('button[id^="login-pesona-"]').filter({ hasText: /Kepala UKPBJ/i }).or(page.locator('#login-pesona-4-btn')).first();
      if (await roleBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
        await roleBtn.click({ force: true });
        await page.waitForTimeout(3000);
      }

      await page.waitForTimeout(1000);
    }
  }

  async openPackage(manifest) {
    const nonTenderLink = this.page.getByRole('link', {
      name: 'Non Tender',
      exact: true
    });
    await nonTenderLink.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await captureGuideStep(this.page, {
      instruction: 'Klik menu Non Tender pada akun Kepala UKPBJ',
      target: nonTenderLink,
      expected: 'Daftar paket yang perlu diverifikasi ditampilkan.'
    });
    await nonTenderLink.click();

    const searchBox = this.page.getByRole('searchbox', { name: 'Cari:' });
    if (await searchBox.isVisible({ timeout: 5000 }).catch(() => false)) {
      await searchBox.fill(manifest.packageName);
    }

    const packageLinkById = this.page.locator(
      `a[href*="/paketnontender/${manifest.packageId}"]`
    ).filter({ hasText: manifest.packageName });
    const exactPackageLink = this.page.getByRole('link', {
      name: manifest.packageName,
      exact: true
    });
    const packageLink = exactPackageLink.and(packageLinkById);
    const packageIsListed = await packageLink.waitFor({
      state: 'visible',
      timeout: 10000
    }).then(() => true).catch(() => false);

    if (packageIsListed) {
      await expect(packageLink).toHaveCount(1);
      const actualName = (await packageLink.textContent())
        ?.replace(/\s+/g, ' ').trim();
      if (!actualName?.includes(manifest.packageName)) {
        throw new Error(
          `Nama paket tidak sama dengan manifest. Aktual: "${actualName}".`
        );
      }
      await captureGuideStep(this.page, {
        instruction: `Klik paket exact ${manifest.packageName}`,
        target: packageLink,
        expected: 'Detail paket Flow 1 terbuka.'
      });
      await packageLink.click();
      await this.page.waitForTimeout(2000);
    } else {
      // DataTables SPSE tidak selalu segera menampilkan paket baru. Manifest
      // adalah boundary antarfow yang authoritative, sehingga URL exact lebih
      // aman daripada memilih paket lain dari daftar yang stale.
      const packageUrl = new URL(
        `/spse/paketnontender/${manifest.packageId}/edit`,
        this.page.url()
      ).toString();
      await this.page.goto(packageUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }

    if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(this.page.url())) {
      // Legacy package links redirect to the shared edit route. Keep the
      // explicit mode marker so the server renders the legacy form instead of
      // the transition shell used by the new UI.
      const legacyPackageUrl = new URL(this.page.url());
      legacyPackageUrl.searchParams.set('legacy', 'true');
      await this.page.goto(legacyPackageUrl.href, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }

    // Re-auth if intercepted by Pomerium/INAPROC
    await this.handleInaprocSsoIfNeeded();

    const form = this.page.locator(
      '[data-testid="edit-paket-form"], #formTambahPaket, #formPaket, #main, main'
    );
    await form.first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    const openedPackageId = this.page.url().match(
      /paketnontender\/([^/?]+)/
    )?.[1];
    assertPackageIdentity({
      expectedId: manifest.packageId,
      actualId: openedPackageId,
      packageName: manifest.packageName,
    });
  }

  async reviewAndMarkComplete() {
    // openPackage menetapkan tab authoritative pada this.page. Jangan memilih
    // ulang tab terakhir karena popup SSO yang stale dapat menjadi false target.
    const page = this.page;
    const currentStep = typeof page.url === 'function'
      ? new URL(page.url()).searchParams.get('step')
      : null;
    const main = page.locator('main, #main').first();
    const mainText = typeof main.textContent === 'function'
      ? ((await main.textContent().catch(() => '')) || '').replace(/\s+/g, ' ')
      : '';
    const legacyAssignmentPersisted = /(?:Ganti|Batal) Pokja Pemilihan/i.test(mainText)
      && /Kirim Pemberitahuan ke Pokja Pemilihan/i.test(mainText);
    if ((usesNewSpseUi() && currentStep === '3')
      || (/Pilih Pokja Pemilihan/i.test(mainText)
        && /Kirim Pemberitahuan ke Pokja/i.test(mainText))
      || legacyAssignmentPersisted) {
      return;
    }
    const legacyAssignmentControls = page.getByRole('link', { name: /Pilih Pokja Pemilihan/i })
      .or(page.getByRole('button', { name: /Pilih Pokja Pemilihan/i }))
      .or(page.locator('#pokjaId, select[name*="pokja" i], select[id*="pokja" i]'));
    const assignmentControls = usesNewSpseUi()
      ? page.locator('a[href$="/panitia"]:visible').or(legacyAssignmentControls)
        .or(page.getByRole('button', { name: /Ganti Pokja Pemilihan/i }))
      : legacyAssignmentControls;
    const assignmentControl = assignmentControls.first();
    let assignmentReady = await assignmentControl.isVisible()
      .catch(() => false);
    if (!assignmentReady && typeof assignmentControl.waitFor === 'function') {
      assignmentReady = await assignmentControl.waitFor({
        state: 'visible',
        timeout: 5000,
      }).then(() => true).catch(() => false);
    }
    if (assignmentReady) return;
    for (let step = 0; step < 3; step++) {
      if (await assignmentControls.first().isVisible()) return;
      // btn-success is styling, not evidence that the review was completed.
      // #setuju is the live action; a non-interactive "Lengkap" label is not.
      const completeButton = usesNewSpseUi()
        ? page.getByRole('button', {
          name: 'Lengkap',
          exact: true
        })
        : page.locator('button#setuju');
      if (await completeButton.isVisible() && await completeButton.isEnabled()) {
        await completeButton.click();
        const dialog = usesNewSpseUi() ? page.getByRole('dialog')
          : page.locator('.bootstrap-dialog:visible, [role="dialog"]:visible')
            .filter({ hasText: 'Apakah Anda yakin paket ini lengkap?' }).first();
        await expect(dialog).toBeVisible({ timeout: 15000 });
        const confirm = dialog.getByRole('button', { name: /^(OK|Ya|Ya, Lengkap|Ya, Tandai Lengkap|Konfirmasi|Lengkap)$/i });
        const [response] = await Promise.all([
          page.waitForResponse(candidate => candidate.request().method() === 'POST'
            && (usesNewSpseUi()
              ? new URL(candidate.url()).origin === new URL(page.url()).origin
              : new URL(candidate.url()).pathname === '/spse/action/nonlelang.paketplctr/allowinvitepokja'),
          { timeout: 30000 }),
          confirm.click(),
        ]);
        if (!response.ok()) {
          throw new Error(`Review Lengkap ditolak server (HTTP ${response.status()}).`);
        }
        // The application reloads the same URL, so URL change is not enough.
        await expect(page.getByRole('button', { name: usesNewSpseUi() ? /Selanjutnya|Pemberitahuan/i : /Selanjutnya/i })
          .or(page.getByRole('link', { name: /Selanjutnya/i }))
          .or(assignmentControls).first(),
        'Review Lengkap belum membuka navigasi penugasan Pokja'
        ).toBeVisible({ timeout: 30000 });
        if (await assignmentControls.first().isVisible()) return;
      }
      const transitionedText = ((await page.locator('main, #main').first()
        .textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
      if ((/Pilih Pokja Pemilihan/i.test(transitionedText)
        || /(?:Ganti|Batal) Pokja Pemilihan/i.test(transitionedText))
        && /Kirim Pemberitahuan ke Pokja/i.test(transitionedText)) {
        return;
      }
      const next = page.getByRole('button', { name: usesNewSpseUi() ? /Selanjutnya|Pemberitahuan/i : /Selanjutnya/i })
        .or(page.getByRole('link', { name: /Selanjutnya/i })).first();
      await expect(next, 'Navigasi resmi Selanjutnya tidak tersedia').toBeVisible();
      const previousUrl = page.url();
      await next.click();
      await expect.poll(async () => {
        return await assignmentControls.first().isVisible()
          || page.url() !== previousUrl;
      }, {
        timeout: 30000,
        message: 'Review tidak berpindah ke langkah berikutnya'
      }).toBe(true);
      await page.waitForLoadState('domcontentloaded');
      if (usesNewSpseUi() && new URL(page.url()).searchParams.get('step') === '3') {
        await assignmentControls.first().waitFor({
          state: 'visible',
          timeout: 30000
        });
        return;
      }
      if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
        // Each legacy step transition drops the query marker. Restore it
        // before the next iteration so step 2/3 does not become the new-UI
        // transition shell.
        const legacyStepUrl = new URL(page.url());
        legacyStepUrl.searchParams.set('legacy', 'true');
        await page.goto(legacyStepUrl.href, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        await page.locator('#formTambahPaket, #setuju, #kirimEmailPokja')
          .first()
          .waitFor({
            state: 'visible',
            timeout: 30000,
          });
      }
    }
    await expect(assignmentControls.first(),
      'Step penugasan Pokja harus tersedia melalui navigasi resmi setelah review.'
    ).toBeVisible({ timeout: 30000 });
  }

  async selectPokjaAndUpload({ pokja, documentPath }) {
    const page = this.getActivePage();
    let pokjaSelected = false;
    const choosePokjaButton = page.getByRole('button', { name: /Pilih Pokja Pemilihan/, }).or(page.getByRole('link', { name: /Pilih Pokja Pemilihan/, })).first();
    const choosePokjaReady = await choosePokjaButton.waitFor({
      state: 'visible',
      timeout: 5000,
    }).then(() => true).catch(() => false);
    if (choosePokjaReady) {
      await choosePokjaButton.click();
      const choice = page.getByRole('link', {
        name: 'Pilih',
        exact: true
      })
        .or(page.getByRole('button', {
          name: 'Pilih',
          exact: true
        }));
      const rows = page.locator('table tbody tr').filter({ has: choice });
      const targetRow = pokja?.name
        ? rows.filter({ hasText: pokja.name }).first()
        : rows.nth(Math.max(0, Number(pokja?.index || 1) - 1));
      await targetRow.waitFor({
        state: 'visible',
        timeout: 15000
      });
      await targetRow.getByRole('link', {
        name: 'Pilih',
        exact: true,
      }).or(targetRow.getByRole('button', {
        name: 'Pilih',
        exact: true
      })).click();
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
        const legacyAfterPokjaUrl = new URL(page.url());
        if (legacyAfterPokjaUrl.searchParams.get('legacy') !== 'true') {
          legacyAfterPokjaUrl.searchParams.set('legacy', 'true');
          await page.goto(legacyAfterPokjaUrl.href, {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          });
        }
      }
      pokjaSelected = true;
    }
    const pokjaSelect = page.locator(
      '#pokjaId, select[name*="pokja" i], select[id*="pokja" i]'
    ).first();
    if (await pokjaSelect.isVisible({ timeout: 10000 }).catch(() => false)) {
      if (pokja?.name) {
        await this.selectOptionMatching(
          pokjaSelect,
          new RegExp(pokja.name, 'i'),
          `Pokja ${pokja.name}`
        );
      } else {
        const options = pokjaSelect.locator('option:not([value=""])');
        const optionCount = await options.count();
        const index = Math.max(0, Number(pokja?.index || 1) - 1);
        if (index >= optionCount) {
          throw new Error(
            `Urutan Pokja ${index + 1} tidak tersedia; jumlah ${optionCount}.`
          );
        }
        const value = await options.nth(index).getAttribute('value');
        await pokjaSelect.selectOption(value);
      }
      pokjaSelected = true;
    }

    // On a resumed Flow 2 the selected Pokja is rendered as persisted text
    // and the chooser is no longer present.  Treat the notification section
    // without the "pilih Pokja terlebih dahulu" warning as persisted state.
    if (!pokjaSelected) {
      const mainText = ((await page.locator('main, #main, #formTambahPaket').first()
        .textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
      const notificationUnlocked = /Kirim Pemberitahuan ke Pokja/i.test(mainText)
        && !/Silakan pilih Pokja Pemilihan terlebih dahulu/i.test(mainText);
      const namedPokjaPersisted = pokja?.name
        ? mainText.toLowerCase().includes(pokja.name.toLowerCase())
        : notificationUnlocked;
      pokjaSelected = namedPokjaPersisted;
    }

    if (!pokjaSelected) {
      throw new Error('Kontrol pemilihan Pokja tidak ditemukan atau belum tersimpan.');
    }
    if (!documentPath || !fs.existsSync(documentPath)) {
      throw new Error(`Dokumen penugasan Pokja tidak ditemukan: ${documentPath}`);
    }
    {
      const packageId = page.url().match(/paketnontender\/([^/?]+)/)?.[1];
      if (!packageId) {
        throw new Error(`ID paket Flow 2 tidak ditemukan: ${page.url()}`);
      }
      const files = usesNewSpseUi() ? page.locator('main') : page.locator('#files');
      const uploadedFile = files.getByText(
        path.basename(documentPath),
        { exact: false }
      ).first();
      if (!await uploadedFile.isVisible().catch(() => false)) {
        await this.uploadSignedFile({
          page,
          packageId,
          absPath: documentPath,
          saveUrl: `${new URL(page.url()).origin}/spse/paketnontender/${packageId}/uploadAttachment`,
          extraForm: { step: 3 },
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        if (!usesNewSpseUi() && /\/spse\/paketnontender\/[^/?]+\/edit/.test(page.url())) {
          const legacyAfterUploadUrl = new URL(page.url());
          legacyAfterUploadUrl.searchParams.set('legacy', 'true');
          await page.goto(legacyAfterUploadUrl.href, {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          });
        }
      }
      await files.getByText(
        path.basename(documentPath),
        { exact: false }
      ).first().waitFor({
        state: 'visible',
        timeout: 30000
      });
    }
  }

  async sendNotificationAndSave() {
    const page = this.getActivePage();
    const emailAlreadySent = page.getByText(
      /Sudah dikirim/i,
      { exact: false }
    ).first();
    if (!await emailAlreadySent.isVisible().catch(() => false)) {
      const sendEmailButton = page.locator(
        '#kirimEmailPokja:visible, button:visible'
      ).filter({ hasText: /Kirim Email/i }).first();
      await sendEmailButton.waitFor({
        state: 'visible',
        timeout: 30000
      });
      await sendEmailButton.click();
      const sendConfirmation = page.getByRole('button', { name: /^(OK|Ya|Kirim|Ya, Kirim)$/, }).first();
      if (await sendConfirmation.isVisible({ timeout: 3000 }).catch(() => false)) {
        await sendConfirmation.click();
      }
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      await page.getByText(/Sudah dikirim/i, { exact: false }).first().waitFor({
        state: 'visible',
        timeout: 30000
      });
    }

    const simpanBtn = page.getByRole('button', { name: /Simpan$/, }).first();
    if (usesNewSpseUi()) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(emailAlreadySent).toBeVisible({ timeout: 30000 });
      return;
    }
    await simpanBtn.waitFor({
      state: 'visible',
      timeout: 15000
    });
    await simpanBtn.waitFor({
      state: 'attached',
      timeout: 15000
    });
    if (!await simpanBtn.isEnabled({ timeout: 30000 })) {
      throw new Error('Tombol Simpan Flow 2 masih disabled.');
    }
    await simpanBtn.click();
    const confirmButton = page.getByRole('button', { name: /^(OK|Ya|Simpan)$/, }).first();
    if (await confirmButton.isVisible({ timeout: 3000 }).catch(() => false)) {
      await confirmButton.click();
    }
    await page.getByText(
      'Data paket telah tersimpan',
      { exact: true }
    ).waitFor({
      state: 'visible',
      timeout: 30000
    });
  }

  async verifyForwardedPackage({
    manifest, pokja, documentPath
  }) {
    const page = this.getActivePage();
    const verifyUrl = new URL(
      `/spse/paketnontender/${manifest.packageId}/edit?step=3`,
      page.url()
    );
    if (!usesNewSpseUi()) verifyUrl.searchParams.set('legacy', 'true');
    await page.goto(verifyUrl.href, { waitUntil: 'domcontentloaded' });
    assertPackageIdentity({
      expectedId: manifest.packageId,
      actualId: page.url().match(/paketnontender\/([^/?]+)/)?.[1],
      packageName: manifest.packageName,
    });

    const main = page.locator('main, #main, #formTambahPaket').first();
    await main.waitFor({
      state: 'visible',
      timeout: 30000
    });
    await page.getByText(/Sudah dikirim/i).first().waitFor({
      state: 'visible',
      timeout: 30000
    });
    // React loads the saved recipient independently from the email status.
    if (pokja?.name) await expect(main).toContainText(pokja.name, { timeout: 30000 });
    const mainText = (await main.innerText()).replace(/\s+/g, ' ');
    if (!mainText.includes(manifest.packageName)) {
      throw new Error('Nama paket pada verifikasi penugasan berbeda dari manifest.');
    }
    if (!/Sudah dikirim/i.test(mainText)) {
      throw new Error('Status email ke Pokja belum persisten setelah reload.');
    }
    const fileName = path.basename(documentPath);
    if (!mainText.includes(fileName)) {
      throw new Error(
        `Dokumen penugasan ${fileName} tidak ditemukan setelah reload.`
      );
    }
    if (pokja?.name && !mainText.includes(pokja.name)) {
      throw new Error(
        `Pokja "${pokja.name}" tidak ditemukan setelah reload.`
      );
    }
    return {
      emailStatus: 'SENT',
      document: fileName,
      documentSha256: crypto.createHash('sha256')
        .update(fs.readFileSync(documentPath)).digest('hex'),
      documentHashSource: 'local_upload_file_not_server_download',
      pokja: pokja?.name || `urutan ${pokja?.index || 1}`,
      packageId: manifest.packageId,
      verifiedAfterReload: true,
      verifiedAt: new Date().toISOString(),
    };
  }
}

instrumentStepEvidence(UkpbjApprovalPage, {
  'reviewAndMarkComplete': 'UKPBJ menyelesaikan review',
  'selectPokjaAndUpload': 'Pokja dan dokumen penugasan terpilih',
  'sendNotificationAndSave': 'Pemberitahuan ke Pokja tersimpan',
  'verifyForwardedPackage': 'Penugasan Pokja terverifikasi setelah reload'
});
