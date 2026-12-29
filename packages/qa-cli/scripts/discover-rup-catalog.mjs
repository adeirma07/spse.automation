/* eslint-disable no-console */
/**
 * Scanner RUP live untuk mengisi katalog `packages/qa-cli/src/data/rup-catalog.json`.
 *
 * Aman dijalankan terpisah setelah sesi Playwright lain selesai (memakai browser
 * read-only, tidak membuat draft atau mutasi apa pun di SPSE).
 *
 * Contoh:
 *   node packages/qa-cli/scripts/discover-rup-catalog.mjs
 *   ENV=PREPRODUCTION node packages/qa-cli/scripts/discover-rup-catalog.mjs --manual-login
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { mergeScannedRupEntries } from '../src/utils/rup-catalog.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../../..');

const baseUrl = process.env.SPSE_BASE_URL || 'https://pengadaan.eproc.dev/spse/';
const targetYear = process.env.SPSE_RUP_YEAR || '2026';
const satkerQuery = process.env.SPSE_RUP_SATKER || '';
const manualLogin = process.argv.includes('--manual-login');

const username = process.env.SPSE_PPK_USERNAME || '';
const password = process.env.SPSE_PPK_PASSWORD || '';

function parsePaguNumber(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw || '').replace(/[^\d,]/g, '').replace(/,\d+$/, '');
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
}

function normalizeRupRecord(record, fallbackMethodGroup) {
  const rupId = String(record.rupCode || record.kode_rup || record.id_rup || record.id || '').trim();
  const name = String(record.name || record.nama_paket || record.nama || '').trim();
  const pagu = parsePaguNumber(record.pagu ?? record.total_pagu ?? record.nilai_pagu ?? 0);
  if (!rupId || pagu <= 0) return null;
  return {
    rupId,
    name: name || `RUP ${rupId}`,
    methodGroup: fallbackMethodGroup,
    jenisPengadaan: record.procurementType || record.jenis_pengadaan || null,
    satker: record.workUnit || record.satker || satkerQuery || null,
    year: String(record.fiscalYear || record.tahun_anggaran || targetYear),
    pagu,
  };
}

async function run() {
  if (!manualLogin && (!username || !password)) {
    throw new Error(
      'Isi SPSE_PPK_USERNAME dan SPSE_PPK_PASSWORD di environment, atau jalankan dengan --manual-login.'
    );
  }

  const browser = await chromium.launch({ headless: !manualLogin });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  const collected = [];

  page.on('response', (response) => {
    try {
      const pathname = new URL(response.url()).pathname;
      if (pathname !== '/graphql' && !pathname.includes('/dt/rencanapaket')) return;
      response.json().then((body) => {
        const currentUrl = page.url();
        const fallbackGroup = currentUrl.includes('rencananontender')
          ? 'penunjukan-langsung'
          : 'tender';
        if (Array.isArray(body?.data)) {
          for (const row of body.data) {
            const norm = normalizeRupRecord(row, fallbackGroup);
            if (norm) collected.push(norm);
          }
          return;
        }
        const visit = (value) => {
          if (!value || typeof value !== 'object') return;
          if (value.__typename === 'RUP' && value.rupCode != null) {
            const norm = normalizeRupRecord(value, fallbackGroup);
            if (norm) collected.push(norm);
          }
          for (const child of Object.values(value)) visit(child);
        };
        visit(body);
      }).catch(() => null);
    } catch {
      // Abaikan response non-URL / non-JSON
    }
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    console.log('Membuka SPSE:', baseUrl);
    if (manualLogin) {
      console.log('Silakan login manual di browser, lalu buka halaman Buat Paket Non-Tender / Tender.');
      console.log('Script menangkap respons RUP otomatis selama 3 menit (tekan Ctrl+C kapan saja untuk berhenti).');
      await page.waitForTimeout(180_000);
    } else {
      console.log('Untuk login SSO/captcha interaktif, gunakan flag --manual-login.');
      await page.waitForTimeout(10_000);
    }
  } finally {
    await browser.close();
  }

  if (collected.length === 0) {
    console.log('Belum ada data RUP baru yang tertangkap.');
    return;
  }

  const result = mergeScannedRupEntries(repoRoot, collected);
  console.log(`Berhasil menyimpan ${result.added} RUP baru (total ${result.total}) ke ${result.filePath}`);
}

run().catch((error) => {
  console.error('Gagal scan RUP:', error.message);
  process.exit(1);
});
