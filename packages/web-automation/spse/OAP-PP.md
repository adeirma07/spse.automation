# OAP Penunjukan Langsung melalui Pejabat Pengadaan

Flow ini melanjutkan draft OAP UI baru yang sudah memiliki HPS, KBKI, afirmasi OAP, dan dokumen persiapan. Metode tetap **Penunjukan Langsung**. Jangan memakai fixture Pengadaan Langsung Cirebon untuk paket OAP DKI.

## Langkah

1. Login PPK menggunakan organisasi dan satuan kerja dari profil.
2. Baca checkpoint draft; pastikan kode RUP dan HPS sesuai profil dan afirmasi OAP tersimpan.
3. Pada Pemberitahuan, pilih Pejabat Pengadaan.
4. Cocokkan **nama, instansi, dan satuan kerja** pada satu baris PP sebelum memilih. Nama yang sama dapat berada pada beberapa satker.
5. Reload untuk memeriksa penugasan tetap tersimpan. Jika penugasan sudah ada, verifikasi nama dan satkernya tanpa memilih ulang.
6. Unggah nota dinas QA bila belum tersimpan. Kirim pemberitahuan hanya bila belum dikirim.
7. Reload dan verifikasi PP, satker penerima, dokumen, status pemberitahuan, serta ID Non Tender.
8. Simpan manifest `SENT_TO_PROCUREMENT_OFFICER`, screenshot, dan video. Penyedia disimpan sebagai `providerPlan`; pemilihan penyedia dilakukan pada persiapan oleh PP, bukan dianggap sudah terjadi pada penugasan ini.

## Konfigurasi

Gunakan profil lokal dengan kredensial yang sudah tersedia; jangan commit profil atau token.

| ENV | Isi |
|---|---|
| `SPSE_OAP_PP_ASSIGN` | `true` untuk mengaktifkan test penugasan |
| `SPSE_OAP_PP_RUN_DIR` | Path absolut folder `draft-checkpoint.json` |
| `SPSE_PP_DISPLAY_NAME` | Nama PP exact |
| `SPSE_PP_ORGANIZATION` | Instansi PP exact dari tabel |
| `SPSE_PP_WORK_UNIT` | Satuan kerja PP exact dari tabel |
| `SPSE_PPK_ORGANIZATION`, `SPSE_PPK_WORK_UNIT` | Persona PPK |
| `SPSE_RUP_ID`, `SPSE_HPS_VALUE` | Harus sama dengan checkpoint |
| `SPSE_RUP_EXACT_PAGU` | Pagu terverifikasi |
| `SPSE_PROVIDER_DISPLAY_NAME` | Penyedia yang dipertahankan untuk tahap berikutnya |
| `SPSE_OUTPUT_PACKAGE_MANIFEST` | Lokasi manifest hasil penugasan |

Jalankan dari `packages/web-automation`, dengan `SPSE_ENV_FILE` mengarah ke profil lokal:

```sh
NODE_OPTIONS='--loader ../../alias-loader.mjs --no-warnings' \
node ../../node_modules/@playwright/test/cli.js \
test spse/tests/e2e/oap-assign-procurement-officer.spec.js \
--project=spse --workers=1 --retries=0
```

`oap-pp-assignee-inspect.spec.js` adalah pembacaan kandidat PP tanpa menunjuk orang. Aktif bila `SPSE_OAP_PP_RUN_DIR` tersedia.

## Data uji DKI, 22 Oktober 2026

- RUP 50391077, DINAS BINA MARGA, Konstruksi, pagu dan HPS Rp300.000.000.
- Draft `01M5HDRVM7EEDZ0YBFT1C2N390`.
- ID Non Tender `01M5HDRVM7EEDZ0YBFT2R8N10C`.
- PP **SPSE TEST PP - Pokja Pemilihan**, **Provinsi DKI Jakarta**, satker **SUKU DINAS SUMBER DAYA AIR KOTA ADMINISTRASI JAKARTA PUSAT**.
- Penyedia untuk tahap berikutnya: **ARMUDI PRADANA KONSULTAN**.
- Jalur UKPBJ/Pokja sebelumnya ditolak `OapHpsBelowLimit`; penugasan PP dan pemberitahuan berhasil.

Flow penugasan berhenti pada penugasan/pemberitahuan PP. Kelanjutan E2E memiliki test terpisah di bawah dan harus dijalankan serta diverifikasi per tahap.

## Kelanjutan E2E OAP PP

Mode `SPSE_OAP_PP_E2E=true` mengaktifkan aktor PP hanya untuk manifest yang memiliki `assignedRole=Pejabat Pengadaan` dan `selectionOfficerType=PP`. Login memakai origin paket dan persona PP/satker exact, tidak dialihkan ke staging-2.

Urutan: `oap-pp-prepare.spec.js` -> `accept-non-tender-provider.spec.js` -> `flow5-explanation.spec.js` -> `flow6-qualification.spec.js` -> `flow6-offer.spec.js` -> `flow7-evaluation-schedule.spec.js` -> `flow7-proof-qualification.spec.js` -> `flow8-negotiation.spec.js` -> `oap-pp-set-winner.spec.js` -> `flow10-winner-announcement-schedule.spec.js` -> `flow10-sppbj.spec.js` -> `flow11-14-econtract-combined.spec.js`.

Persetujuan persiapan PP dilakukan melalui tombol **Mengumumkan Paket Non Tender**. Hasil persetujuan tersimpan sebagai `PP_APPROVED`, bukan `POKJA_APPROVED`. Pada staging yang diamati, penetapan pemenang PP langsung tersimpan tanpa tabel persetujuan pemenang tambahan. Bukti wajib mencakup POST penetapan paket yang sama, indikator pemenang persisten, dan pengumuman resmi. Persetujuan awal persiapan tetap satu PP. Validasi tiga Pokja tetap berlaku pada jalur UKPBJ/Pokja.

Nama beberapa spec dan field evidence lama masih menyebut Pokja demi kompatibilitas. Pada mode PP, `SelectionOfficerLoginPage` dan fixture aktor secara eksplisit memakai kredensial PP dari profil, bukan kredensial anggota Pokja. Jangan memakai spec `flow9-set-winner.spec.js` yang mensyaratkan tiga anggota; gunakan `oap-pp-set-winner.spec.js`.

Run harus berhenti pada kegagalan, menyimpan checkpoint, dan tidak mengubah status manual. Jika dokumen e-Kontrak berhasil tetapi kontrol signing tidak tersedia, laporkan pemeriksaan signing terpisah; jangan menyatakan SIGNED. Hasil E2E tiap run harus dinilai dari laporan dan checkpoint aktual, bukan daftar urutan ini.
