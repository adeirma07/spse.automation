# Panduan Flow Tender

Seluruh runner dan modul **Tender** sudah tersedia di `packages/web-automation/spse/tender/` dan `packages/web-automation/scripts/run-spse-tender*.mjs`.

---

## 1. Perintah Cepat

```bash
# Lihat daftar seluruh tahap Tender
npm run flow:tender:list

# Cek status checkpoint manifest Tender saat ini
npm run flow:tender:status

# Lanjutkan tahap berikutnya yang siap dari checkpoint manifest
npm run flow:tender:resume

# Jalankan 1 tahap tertentu (contoh: ppk, assignment)
npm run test:tender --workspace=packages/web-automation -- --stage ppk

# Preset skenario Cirebon Dishub (cek prasyarat dulu)
npm run flow:tender:cirebon -- --preflight

# Jalankan penyedia secara paralel (multi-provider)
npm run flow:tender:parallel -- --help
```

---

## 2. Daftar Spec Tender (`packages/web-automation/spse/tests/e2e/`)

| Kategori | File Spec |
| --- | --- |
| Workflow utama | `tender-workflow.spec.js` |
| Multi-provider paralel | `tender-provider-parallel.spec.js` |
| Discovery & inspeksi | `tender-discovery.spec.js`, `tender-new-ui-discovery.spec.js`, `tender-offer-discovery.spec.js`, `tender-opening-inspect.spec.js`, `tender-finalization-inspect.spec.js` |
| Rekonsiliasi tahap | `tender-offer-reconcile.spec.js`, `tender-opening-reconcile.spec.js`, `tender-evaluation-reconcile.spec.js`, `tender-finalization-reconcile.spec.js` |
| Pemenang & penandatanganan | `tender-winner-complete.spec.js`, `tender-signing-guide.spec.js` |
| Pembuatan dasar | `create-tender.spec.js` |

---

## 3. Variabel `.env` Penting untuk Tender
- `SPSE_TENDER_PASSWORD`: password bersama akun internal Tender
- `SPSE_TENDER_PROVIDER_USERNAME/PASSWORD` (serta `_2_` dan `_3_` untuk multi-provider)
- `SPSE_TENDER_RUP_ID`, `SPSE_TENDER_YEAR`
- `SPSE_TENDER_MANIFEST`: lokasi file manifest checkpoint (jangan hapus `inFlight` secara manual saat gagal)
- `SPSE_TENDER_POKJA_NAME`, `SPSE_TENDER_KUPPBJ_DISPLAY_NAME`, `SPSE_TENDER_PROVIDER_DISPLAY_NAME`

---

## 4. Referensi Mendalam
- [Tender README](../../packages/web-automation/spse/tender/README.md)
- [New UI Tender](../../packages/web-automation/spse/tender/NEW-UI-TENDER.md)
- [Parallel Providers](../../packages/web-automation/spse/tender/PARALLEL-PROVIDERS.md)
- [Skenario Cirebon Dishub](../../packages/web-automation/spse/tender/CIREBON-DISHUB.md)
- [Validasi Finalisasi & e-Kontrak](../../packages/web-automation/spse/tender/FINALIZATION-VALIDATION.md)
