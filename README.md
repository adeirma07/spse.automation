# SPSE Automation Starter

Project automation **SPSE (Playwright + JavaScript)** yang ringan dan siap dibagikan ke tim — lengkap dengan **CLI Interaktif** dan **Web UI Lokal (`SPSE Buat Paket Studio`)**.

> **Ringan & aman:** bundle starter ini tidak menyertakan `node_modules/`, `playwright-report/`, `test-results/`, `outputs/`, `.auth/`, `.local/`, maupun file `.env` pribadi.

---

## Quick Start (5 Menit)

Pastikan **Node.js >= 20** sudah terpasang, lalu jalankan dari root folder repo:

```bash
# 1. Install dependency & browser Chromium
npm ci
npx playwright install chromium

# 2. Siapkan file environment lokal
cp .env.example .env
# Edit .env lalu isi URL, akun uji, dan data RUP sesuai environment Anda

# 3. Verifikasi lokal (aman, tidak membuka browser & tidak mengubah data SPSE)
npm run test:spse:unit
node --test packages/qa-cli/src/tests/spse-flows.test.js
```

Jika langkah 3 lulus, environment Anda siap dipakai!

---

## Cara Termudah: Web UI & CLI Interaktif

```bash
# Web UI Lokal (otomatis buka http://127.0.0.1:4310)
npm run spse:ui

# Opsi port custom / tanpa auto-open browser
npm run spse:ui -- --port 4320 --no-open

# CLI Interaktif di terminal (1 perintah untuk buat / lanjutkan paket)
npm run spse:buat-paket

# Preview rencana eksekusi tanpa menjalankan browser
npm run spse:buat-paket -- --dry-run
```

### Fitur Web UI (`SPSE Buat Paket Studio`)
- **Buat Paket Baru** atau **Lanjutkan Paket** dari manifest yang sudah tersimpan (auto-deteksi status `SENT_TO_UKPBJ` → `SENT_TO_POKJA` → `POKJA_APPROVED` → `ACCEPTED_BY_PROVIDER` → dst.).
- **Peta Tahap Visual** (hijau = selesai, biru = akan dijalankan, abu = belum dipilih) + quick preset chips.
- **Katalog RUP & Filter Pagu** (`~1 jt`, `< 100 jt`, `< 250 jt`, `< 1 M`, `≥ 1 M`) + tombol **+ Tambah RUP Manual**.
- **Custom Akun Aktor** (PPK, KUPPBJ, Pokja 1–3, Penyedia 1–3, PP) dengan penyimpanan profil lokal aman (`packages/qa-cli/.local/`, permission `0o600`, gitignored).
- **Live Log Terminal**, filter *Error saja*, tombol **Stop**, dan perintah **Resume** otomatis jika gagal.

---

## Katalog Flow & Perintah Cepat

| Kategori | Sub-Flow | Dokumentasi | Contoh Command |
| --- | --- | --- | --- |
| **Non-Tender** | Penunjukan Langsung **Pokja** | [docs/flows/NON-TENDER.md](docs/flows/NON-TENDER.md#1-penunjukan-langsung-pokja) | `npm run flow:non-tender:pl-pokja:preflight -- --session 30` |
| **Non-Tender** | Penunjukan Langsung **PP** | [docs/flows/NON-TENDER.md](docs/flows/NON-TENDER.md#2-penunjukan-langsung-pp-pejabat-pengadaan) | `npm run flow:non-tender:pl-pp:assign` |
| **Non-Tender** | **Pengadaan Langsung** | [docs/flows/NON-TENDER.md](docs/flows/NON-TENDER.md#3-pengadaan-langsung) | `npm run flow:non-tender:pengadaan-langsung:create` |
| **Tender** | Seluruh Flow Tender | [docs/flows/TENDER.md](docs/flows/TENDER.md) | `npm run flow:tender:list` |

### Utilitas Penting
```bash
# Export bundle ringan (.zip + folder bersih) untuk dibagikan ke tim
npm run export:starter

# Scan katalog RUP live (read-only) ke packages/qa-cli/src/data/rup-catalog.json
node packages/qa-cli/scripts/discover-rup-catalog.mjs --manual-login

# Lihat daftar test Playwright tanpa menjalankannya
npm run test:spse -- --list

# Buka UI debug Playwright
npm run test:spse:ui

# Buka laporan hasil run terakhir
npm run report:spse
```

---

## Panduan Lengkap
- **Setup & Troubleshooting:** [docs/SETUP-DAN-TROUBLESHOOTING.md](docs/SETUP-DAN-TROUBLESHOOTING.md)
- **Semua Alur Non-Tender:** [docs/flows/NON-TENDER.md](docs/flows/NON-TENDER.md)
- **Semua Alur Tender:** [docs/flows/TENDER.md](docs/flows/TENDER.md)
- **Referensi teknis mendalam (opsional):**
  - [Panduan Operasional](packages/web-automation/spse/PANDUAN-OPERASIONAL.md)
  - [Preproduction](packages/web-automation/spse/PREPRODUCTION.md)
  - [OAP PP](packages/web-automation/spse/OAP-PP.md)
  - [Tender README](packages/web-automation/spse/tender/README.md)
  - [Aturan Kontribusi](CONTRIBUTING.md)

---

## Struktur Folder Utama
```text
spse-automation-starter/
├── .env.example                 # Template konfigurasi environment
├── README.md                    # Quick start & katalog flow
├── docs/                        # Panduan setup & alur Non-Tender/Tender
└── packages/
    ├── web-automation/          # Spec Playwright, POM, runner, fixtures
    ├── common-module/           # Helper config environment
    └── qa-cli/                  # CLI interaktif, Web UI Studio, katalog RUP, exporter
```

> **Catatan keamanan:** Jangan pernah commit atau bagikan `.env`, `.env.preproduction`, `packages/qa-cli/.local/`, folder `.auth/`, `runtime/`, atau `outputs/`.
