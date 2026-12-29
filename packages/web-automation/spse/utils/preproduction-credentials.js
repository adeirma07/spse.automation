import { captureGuideStep } from './guide-capture.js';

/** Preproduction INAPROC uses a combined email/password form after email discovery. */
export async function completePreproductionCredentials(page, username, password, environment = process.env) {
  if (environment.ENV?.trim().toUpperCase() !== 'PREPRODUCTION') return false;
  for (let attempt = 0; attempt < 8; attempt++) {
    const email = page.locator('input[type="email"]:visible, input[name="username"]:visible, input[name="email"]:visible').first();
    const secret = page.locator('input[type="password"]:visible').first();
    if (await secret.isVisible().catch(() => false)) {
      if (await email.isVisible().catch(() => false)) await email.fill(username);
      await secret.fill(password);
      await captureGuideStep(page, {
        instruction: 'Kredensial akun preproduction terisi dan sandi tersensor',
        action: 'Isi'
      });
      await page.getByRole('button', { name: /^(Masuk|Lanjut|Log in|Login)$/i }).first().click({ noWaitAfter: true });
      await secret.waitFor({
        state: 'hidden',
        timeout: 30000
      }).catch(async () => {
        await captureGuideStep(page, {
          instruction: 'Login preproduction tertahan pada autentikasi',
          action: 'Gagal'
        });
        throw new Error('Login preproduction belum selesai; periksa pesan validasi atau CAPTCHA pada evidence.');
      });
      return true;
    }
    if (await email.isVisible().catch(() => false)) {
      await email.fill(username);
      await page.getByRole('button', { name: /^(Masuk|Lanjut|Masuk atau Daftar|Login)$/i }).first().click({ noWaitAfter: true });
      await page.waitForTimeout(1000);
      continue;
    }
    if (await page.locator('button[id^="login-pesona-"]').first().isVisible().catch(() => false)) return true;
    if (new URL(page.url()).hostname === new URL(environment.SPSE_BASE_URL).hostname && /LOGOUT/i.test(await page.locator('body').innerText())) return true;
    await page.waitForTimeout(1000);
  }
  throw new Error('Form autentikasi preproduction tidak tersedia; lihat evidence login.');
}
