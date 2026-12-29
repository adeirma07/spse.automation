# Setup Lokal & Troubleshooting (QA Pemula)

## 1. Prasyarat
- **Node.js** versi `>= 20.0.0` (cek dengan `node -v`)
- **npm** (bawaan Node.js)
- **VS Code** + ekstensi **Playwright Test for VSCode** (opsional tapi sangat membantu)
- Akses jaringan/VPN ke environment SPSE tujuan (SIT / UAT / Preproduction)

## 2. Langkah Instalasi
```bash
npm ci
npx playwright install chromium
cp .env.example .env
```

Isi `.env` sesuai environment yang dipakai:
- `ENV=SIT` (default), `ENV=UAT`, atau `ENV=PREPRODUCTION`
- `SPSE_BASE_URL` — URL aplikasi SPSE
- `SPSE_UI_MODE` — `legacy` (default) atau `new`
- Kredensial akun per role (PPK, UKPBJ/Pokja, PP, Penyedia)

Untuk SIT/UAT yang masih memakai konfigurasi JSON, siapkan juga `packages/common-module/config/env.sit.json` atau `env.uat.json` secara lokal (minta dari tim, jangan di-commit).

## 3. Verifikasi Sebelum Run E2E
```bash
npm run test:spse:unit
npm run lint:spse:check
npm run test:spse -- --list
```

## 4. Troubleshooting Umum

| Masalah | Penyebab Umum | Solusi |
| --- | --- | --- |
| `Error: Cannot find module ...` | Belum install dependency | Jalankan `npm ci` dari root repo |
| `Executable doesn't exist at .../chromium` | Browser Playwright belum terpasang | Jalankan `npx playwright install chromium` |
| Login gagal / satker tidak unik | Akun punya >1 satker untuk organisasi yang sama | Pastikan `workUnit` / `SPSE_*_WORK_UNIT` diisi exact sesuai pilihan di UI |
| Selector / UI berbeda | Mode UI salah (`legacy` vs `new`) | Set `SPSE_UI_MODE=new` atau `legacy` sesuai paket |
| Run sebelumnya gagal di tengah jalan | Ada `inFlight` atau status belum selesai di manifest | Cek kondisi paket di browser dulu, lalu lanjutkan dengan `--resume --manifest <path>`; jangan edit `status`/`revision` manual |
| Timeout saat load halaman | VPN/server lambat atau session expired | Coba `--headed` atau `npm run test:spse:ui` untuk melihat posisi layar saat gagal |
