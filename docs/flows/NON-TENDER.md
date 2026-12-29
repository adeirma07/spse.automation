# Panduan Flow Non-Tender

Seluruh alur **Non-Tender** di repo ini dibagi menjadi **3 sub-flow utama**:
1. [Penunjukan Langsung Pokja](#1-penunjukan-langsung-pokja)
2. [Penunjukan Langsung PP (Pejabat Pengadaan)](#2-penunjukan-langsung-pp-pejabat-pengadaan)
3. [Pengadaan Langsung](#3-pengadaan-langsung)

> **Catatan penting:** Jalankan selalu dengan `workers=1` dan `retries=0` (sudah diatur di script) agar manifest paket tidak bentrok.

---

## 1. Penunjukan Langsung Pokja

Alur lengkap dari pembuatan paket oleh **PPK** → persetujuan **UKPBJ/Pokja** → penawaran **Penyedia** → evaluasi/negosiasi/pemenang → **SPPBJ & e-Kontrak**.

### Perintah Utama
```bash
# 1. Cek prasyarat tanpa membuka browser (disarankan untuk pemula)
npm run flow:non-tender:pl-pokja:preflight -- --session 30

# 2. Jalankan Flow 1–6 (tampil browser)
npm run flow:non-tender:pl-pokja -- --headed --session 30

# 3. Lanjutkan paket yang sudah ada dari manifest
npm run flow:non-tender:pl-pokja -- --resume --manifest /absolute/path/package-manifest.json

# 4. Lanjutkan tahapan jadwal (stages 1–9 / Flow 5–11)
npm run flow:non-tender:pl-pokja:stages -- --manifest /absolute/path/package-manifest.json --headed
```

### Spec Inti (`packages/web-automation/spse/tests/e2e/`)
- Pembuatan & persetujuan: `create-non-tender.spec.js`, `approve-non-tender-ukpbj.spec.js`, `approve-non-tender-pokja.spec.js`, `accept-non-tender-provider.spec.js`
- Penjelasan s.d. pemenang: `flow5-explanation.spec.js`, `flow6-qualification.spec.js`, `flow6-offer.spec.js`, `flow7-evaluation-schedule.spec.js`, `flow7-proof-qualification.spec.js`, `flow8-negotiation.spec.js`, `flow9-set-winner.spec.js`
- SPPBJ & e-Kontrak: `flow10-winner-announcement-schedule.spec.js`, `flow10-sppbj.spec.js`, `flow11-contract.spec.js`, `flow11-14-econtract-combined.spec.js`, `flow12-econtract-sskk.spec.js`, `flow13-econtract-spp.spec.js`, `flow14-econtract-payment.spec.js`, `flow15-econtract-status.spec.js`

---

## 2. Penunjukan Langsung PP (Pejabat Pengadaan)

Alur **Penunjukan Langsung** yang diproses oleh **1 Pejabat Pengadaan (PP)** (tanpa UKPBJ/3 Pokja), termasuk skenario **OAP**.
Referensi detail ENV & persona exact ada di [OAP-PP.md](../../packages/web-automation/spse/OAP-PP.md).

### Prasyarat ENV Tambahan
- `SPSE_OAP_PP_ASSIGN=true`
- `SPSE_OAP_PP_RUN_DIR=<path absolut folder draft-checkpoint.json>`
- `SPSE_PP_DISPLAY_NAME`, `SPSE_PP_ORGANIZATION`, `SPSE_PP_WORK_UNIT`
- `SPSE_OAP_PP_E2E=true` (untuk tahap lanjutan setelah penugasan PP)

### Perintah Utama
```bash
# Penugasan PP oleh PPK
npm run flow:non-tender:pl-pp:assign

# Persiapan & pengumuman paket oleh PP
npm run flow:non-tender:pl-pp:prepare

# Penetapan pemenang oleh PP (jangan pakai flow9-set-winner.spec.js)
npm run flow:non-tender:pl-pp:winner
```

### Urutan Spec Lanjutan (`SPSE_OAP_PP_E2E=true`)
`oap-assign-procurement-officer.spec.js` → `oap-pp-prepare.spec.js` → `accept-non-tender-provider.spec.js` → `flow5-explanation.spec.js` → `flow6-qualification.spec.js` → `flow6-offer.spec.js` → `flow7-evaluation-schedule.spec.js` → `flow7-proof-qualification.spec.js` → `flow8-negotiation.spec.js` → `oap-pp-set-winner.spec.js` → `flow10-winner-announcement-schedule.spec.js` → `flow10-sppbj.spec.js` → `flow11-14-econtract-combined.spec.js`

---

## 3. Pengadaan Langsung

Alur **Pengadaan Langsung** dari PPK langsung ke **Pejabat Pengadaan (PP)**.
(Catatan: metode `Pengadaan Langsung` pada alur 5 tahap tidak memiliki tahap Pemberian Penjelasan / Flow 5.)

### Perintah Utama
```bash
# 1. Buat draft paket Pengadaan Langsung (PPK)
npm run flow:non-tender:pengadaan-langsung:create

# 2. Persiapan jadwal oleh PP
npm run flow:non-tender:pengadaan-langsung:setup

# 3. Lengkapi konfigurasi draft oleh PP
npm run flow:non-tender:pengadaan-langsung:configure
```

### Spec Terkait (`packages/web-automation/spse/tests/e2e/`)
- Pembuatan & resume: `create-non-tender-pp.spec.js`, `resume-non-tender-pp.spec.js`
- Discovery & upload HPS pendukung: `flow1-procurement-officer-draft-discovery.spec.js`, `flow1-procurement-officer-supporting-hps-discovery.spec.js`, `flow1-procurement-officer-supporting-hps-upload.spec.js`
- Setup & konfigurasi PP: `flow2-procurement-officer-setup.spec.js`, `flow3-procurement-officer-configure.spec.js`, `flow3-procurement-officer-config-discovery.spec.js`, `flow4-procurement-officer-announcement-discovery.spec.js`
- e-Kontrak (shared dengan Penunjukan Langsung): `flow12-econtract-sskk.spec.js`, `flow13-econtract-spp.spec.js`, `flow14-econtract-payment.spec.js`, `flow15-econtract-status.spec.js`
