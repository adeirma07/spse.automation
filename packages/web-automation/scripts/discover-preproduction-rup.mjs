import { writeDiagnostic } from '../spse/utils/diagnostic-output.js';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { env } from '../../common-module/config/index.js';
import { LoginPage } from '../spse/pom/auth/login.page.js';
import { NonTenderPage } from '../spse/pom/paket/non-tender.page.js';

if (process.env.ENV?.toUpperCase() !== 'PREPRODUCTION') {
  throw new Error('Jalankan dengan ENV=PREPRODUCTION.');
}
const output = path.resolve('outputs/preproduction-rup');
fs.mkdirSync(output, { recursive: true });
const manualLogin = process.argv.includes('--manual-login');
const authPath = path.resolve('packages/web-automation/spse/.auth/preproduction-ppk.json');
const browser = await chromium.launch({
  headless: !manualLogin,
  channel: process.env.SPSE_BROWSER_CHANNEL || undefined
});
const context = await browser.newContext({
  ignoreHTTPSErrors: true,
  timezoneId: 'Asia/Jakarta',
  storageState: fs.existsSync(authPath) && !manualLogin ? authPath : undefined,
});
const page = await context.newPage();
page.setDefaultTimeout(20000);
let active = page;
try {
  const user = env.SPSE_PLATFORM.USER.PPK;
  const login = new LoginPage(page);
  if (manualLogin) {
    await page.goto(env.SPSE_PLATFORM.BASE_URL);
    writeDiagnostic('Selesaikan login dan CAPTCHA sebagai PPK Kota Surabaya / Dinas Pendidikan pada browser.');
    const deadline = Date.now() + 10 * 60 * 1000;
    let authenticated = false;
    while (Date.now() < deadline) {
      for (const candidate of context.pages()) {
        if (candidate.isClosed()) continue;
        if (new URL(candidate.url()).origin === new URL(env.SPSE_PLATFORM.BASE_URL).origin
          && await login.isAuthenticated(candidate, 500)) {
          active = candidate;
          authenticated = true;
          break;
        }
      }
      if (authenticated) break;
      await page.waitForTimeout(1000);
    }
    if (!authenticated) throw new Error('Login manual belum selesai dalam 10 menit.');
    fs.mkdirSync(path.dirname(authPath), { recursive: true });
    await context.storageState({ path: authPath });
    fs.chmodSync(authPath, 0o600);
  } else {
    active = await login.login(user.username, user.password, env.SPSE_PLATFORM.BASE_URL, {
      organization: process.env.SPSE_PPK_ORGANIZATION,
      workUnit: process.env.SPSE_PPK_WORK_UNIT,
    });
  }
  const nonTender = new NonTenderPage(active);
  await nonTender.navigateToBuatPaket(user.username, user.password, {
    baseUrl: env.SPSE_PLATFORM.BASE_URL,
    organization: process.env.SPSE_PPK_ORGANIZATION,
    workUnit: process.env.SPSE_PPK_WORK_UNIT,
  });
  active = nonTender.getActivePage();
  const findings = [];
  for (const jenisPengadaanLabel of ['Pengadaan Barang', 'Pekerjaan Konstruksi', 'Jasa Konsultansi', 'Jasa Lainnya']) {
    await nonTender.selectSatkerAndMetode({
      tahun: process.env.SPSE_RUP_YEAR || '2026',
      satkerQuery: process.env.SPSE_RUP_SATKER,
      metodeLabel: 'Penunjukan Langsung',
      jenisPengadaanLabel,
    });
    const scripts = await active.locator('script:not([src])').allTextContents();
    const dataRoute = scripts.join('\n').match(/url:\s*['"]([^'"]*\/spse\/dt\/rencanapaketpl[^'"]*)['"]/);
    if (!dataRoute) throw new Error('Endpoint tabel RUP tidak ditemukan pada halaman legacy.');
    const dataUrl = new URL(dataRoute[1], active.url());
    dataUrl.searchParams.set('draw', '1');
    dataUrl.searchParams.set('start', '0');
    dataUrl.searchParams.set('length', '100');
    const response = await context.request.get(dataUrl.href);
    if (!response.ok()) throw new Error(`Endpoint RUP merespons HTTP ${response.status()}.`);
    const payload = await response.json();
    if (!Array.isArray(payload.data)) throw new Error('Respons RUP tidak memiliki array data.');
    await active.locator('#tblLelang').waitFor({
      state: 'visible',
      timeout: 30000
    });
    findings.push({
      jenisPengadaanLabel,
      url: active.url(),
      count: payload.data.length,
      recordsTotal: payload.recordsTotal,
      recordsFiltered: payload.recordsFiltered,
      candidates: payload.data,
      rows: await active.locator('#tblLelang tbody tr').allInnerTexts()
    });
    await active.screenshot({
      path: path.join(output, `rup-${findings.length}.png`),
      fullPage: true
    });
  }
  fs.writeFileSync(path.join(output, 'candidates.json'), JSON.stringify({
    checkedAt: new Date().toISOString(),
    findings
  }, null, 2));
  writeDiagnostic(JSON.stringify(findings.map(({
    jenisPengadaanLabel, count, candidates
  }) => ({
    jenisPengadaanLabel,
    count,
    candidates
  })), null, 2));
} catch (error) {
  // Save the surface, without cookies, storage state, or authentication query strings.
  fs.writeFileSync(path.join(output, 'failure.txt'), `${error.message}\n${await active.locator('body').innerText().catch(() => '')}`);
  await active.screenshot({
    path: path.join(output, 'failure.png'),
    fullPage: true
  }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
