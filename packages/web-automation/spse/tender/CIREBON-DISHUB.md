# Automation Tender — Kota Cirebon, Dinas Perhubungan

**Status update 27 Oktober 2026:** Checkpoint PPK, assignment UKPBJ, persiapan, persetujuan Pokja 1–3, pengumuman, pendaftaran tiga penyedia (17, 18, 7), klarifikasi, dan pengiriman kualifikasi ketiga penyedia tercatat selesai. Manifest dan live detail memastikan kualifikasi penyedia 17 berstatus **Sudah dikirim**; manifest mencatat status yang sama untuk penyedia 18 dan 7. Tahap berikutnya `offer1`; belum ada penawaran yang dikirim. Harga QA yang disetujui: provider 17 Rp1.900.000, provider 18 Rp1.850.000, dan provider 7 Rp1.950.000. Saat inspeksi live, detail paket di `pengadaan.eproc.dev` menampilkan merek/judul **SPSE V5 [Latihan]**. Tombol `Unggah Penawaran` mengarah ke `/spse/lelang/{tenderId}/uploader`; rute ini sempat dibuka sekali dengan GET read-only dan tampil berjudul “Apendo”. Tidak ada file atau penawaran yang dikirim. Sesuai arahan untuk tidak memakai APENDO, adapter berhenti sebelum aksi apa pun pada halaman itu; tahap penawaran langsung SPSE v6 belum terverifikasi. Lihat [analisis UI baru dan status paket](NEW-UI-TENDER.md). Nilai dan dokumen QA hanya untuk kelas simulasi.

Skenario mengikuti arahan 26 Oktober 2026: gunakan profil Kota Cirebon dari flow Non Tender awal, satker DINAS PERHUBUNGAN, dan pilih RUP Tender yang tersedia. Konfigurasi akun dibaca dari sumber yang sama dengan OAP/Non Tender. Tidak menyalin password ke kode.

## Akun dan data

| Aktor | Sumber kredensial |
|---|---|
| PPK | PPK canonical dari common-module/config; `SPSE_PPK_USERNAME/PASSWORD` jika tersedia, selain itu konfigurasi SIT/UAT |
| Kepala UKPBJ | `SPSE_UKPBJ_USERNAME/PASSWORD` |
| Pokja 1, 2, 3 | `SPSE_POKJA_1_USERNAME/PASSWORD` sampai `SPSE_POKJA_3_USERNAME/PASSWORD` |
| Penyedia | Preset Tender memakai `SPSE_TENDER_PROVIDER_*`, `SPSE_TENDER_PROVIDER_2_*`, dan `SPSE_TENDER_PROVIDER_3_*`; fallback akun OAP memakai `SPSE_PROVIDER_*` |

Dengan konfigurasi lokal, PPK adalah `spseppkmultisingle@mailnesia.com`; UKPBJ `spsekuppbjmm@mailnesia.com`; Pokja `spsepokjammm@mailnesia.com`, `spsepokjamms@mailnesia.com`, `spsepokjamsm@mailnesia.com`. Sesuai arahan QA, akun Tender dipisah menjadi penyedia 17, 18, dan 7 dengan password yang sama seperti profil penyedia OAP lokal. Profil OAP umum tidak ditimpa. Preflight hanya menampilkan username dan status konfigurasi, tanpa password.

Preset mematok persona PPK **KOTA CIREBON / DINAS PERHUBUNGAN** dan organisasi UKPBJ/Pokja **KOTA CIREBON**. Tim default **Cirebon Pokja Trial** dengan Zelaya Susanti, Agus Iswahyudi, dan Najwa Yuliarti. Tim/nama tetap harus sesuai akses server. Jangan mengaktifkan profil DKI dengan preset Cirebon.

Untuk preset Cirebon, host default adalah `pengadaan.eproc.dev` (Mode Pelatihan); override dengan `SPSE_TENDER_BASE_URL` bila deployment berubah. `SPSE_TENDER_FALLBACK_URL` hanya untuk pergantian host yang disengaja. `SPSE_BASE_URL` profil OAP tetap dipakai ketika sumber akun OAP diaktifkan tanpa preset Cirebon.

RUP OAP, HPS OAP, afirmasi OAP, penugasan PP, serta manifest Non Tender tidak diambil. Metode dipatok **Tender**, jenis default **Pekerjaan Konstruksi**, tahun default 2026. `SPSE_TENDER_JENIS_PENGADAAN` dan `SPSE_TENDER_YEAR` dapat menggantinya. Filter satker harus cocok exact.

RUP yang dipilih: **66517344 — Revitalisasi Gapura Batas Kota (Tuparev)**, DINAS PEKERJAAN UMUM DAN TATA RUANG, TA 2026, Tender Konstruksi, pagu **Rp500.000.000**. PPK login tetap sebagai Dinas Perhubungan. Jika baris berubah atau tidak bisa dipilih, runner berhenti; RUP tidak diganti diam-diam. `SPSE_TENDER_RUP_ID`, `SPSE_TENDER_RUP_NAME`, `SPSE_TENDER_SATKER`, dan `SPSE_TENDER_YEAR` dapat mengunci/mengubah pilihan secara eksplisit. ID hasil pemilihan, pagu, dan satker disimpan sebelum pembuatan draft; pemilihan ulang memakai ID exact.

HPS simulasi Cirebon berisi satu item dummy **Pekerjaan revitalisasi gapura - simulasi QA**, total **Rp2.000.000**, dengan KBKI `Jasa konstruksi umum untuk bangunan bukan tempat tinggal` (kode 54 - 541). Nilai ini hanya untuk validasi teknis di kelas pelatihan dan bukan estimasi pengadaan nyata. Override rincian melalui `SPSE_TENDER_HPS_ITEMS` (array JSON, setiap item memiliki `jenisBarang`, `satuan`, `harga`, `keterangan`, `query`, `selectText`). Dokumen pendukung dibuat khusus QA dan diberi penanda tidak berlaku.

## Urutan dan cakupan implementasi

| Tahap | Aktor | Implementasi |
|---|---|---|
| `ppk` | PPK | Pilih RUP, nama paket, HPS/KBKI, dokumen persiapan, pilih Kepala UKPBJ, upload Nota Dinas dan kirim pemberitahuan — UI baru sudah live-verified |
| `assignment` | UKPBJ | Pilih tim Pokja exact, upload Nota Dinas UKPBJ, kirim pemberitahuan — live-verified |
| `preparation` | Pokja 1 | Adapter dokumen, parameter, kualifikasi, 12 jadwal, undangan dan BA reviu — tersimpan dan diverifikasi ulang |
| `approval1`–`approval3` | Masing-masing Pokja | Persetujuan anggota dan verifikasi persisten |
| `announcement` | Pokja 1 | Status aktif direkonsiliasi dari daftar PPK dan detail Tender |
| `registration` | Penyedia 17, 18, 7 | Modal Pakta untuk Tender yang cocok; pendaftaran ketiganya diverifikasi setelah kembali ke Beranda |
| `clarification` | Pokja 1 | Checkpoint native live-verified: kelas QA setelah batas jadwal, detail/forum Tender exact, counter 0/0; tidak mengirim pertanyaan/jawaban |
| `qualificationSubmission1`–`qualificationSubmission3` | Penyedia 17, 18, 7 | Status pascakirim “Sudah dikirim” tersimpan pada manifest untuk ketiga akun |
| `offer1`–`offer3` | Penyedia 17, 18, 7 | Harga QA siap. Host live yang dipakai menampilkan rute unggah “Apendo”; adapter penawaran v6 menunggu endpoint/UI yang benar |
| `opening` | Pokja 1 | Pembukaan penawaran SPSE; belum dijalankan dan menunggu tiga penawaran terkirim |
| `evaluation` / `qualification` | Pokja 1 | Memerlukan resep evaluasi/SIKaP dan pembuktian |
| `winner` / `objection` | Pokja 1 | Memerlukan resep BAHP, pemenang dan sanggah |
| `sppbj` / `contract` | PPK | Memerlukan resep SPPBJ, kontrak dan bukti signing |

Persetujuan satu PP pada OAP tidak menggantikan tiga persetujuan Pokja Tender. Spec Non Tender tidak dipanggil untuk tahap lanjutan Tender. Aplikasi APENDO/SPamKoDok tidak dijalankan. Rute `/uploader` hanya dibuka dengan GET untuk identifikasi judul; tidak ada file atau penawaran yang dikirimkan. Endpoint langsung SPSE v6 harus diverifikasi sebelum penawaran QA dikirim. TTE e-Kontrak tetap harus diselesaikan oleh penandatangan QA berwenang melalui mekanisme resmi.

## Menjalankan dari root repository

```sh
# Analisis konfigurasi, akun dan kekurangan tiap tahap; tanpa browser/mutasi.
npm run test:tender:cirebon --workspace=@automation/web -- --preflight

# Login PPK, filter Dishub/Tender dan baca kandidat RUP; tanpa membuat paket.
npm run test:tender:cirebon --workspace=@automation/web -- --discover

# Lihat urutan dan checkpoint.
npm run test:tender:cirebon --workspace=@automation/web -- --list
npm run test:tender:cirebon --workspace=@automation/web -- --status

# Membuat paket baru dan menjalankan tahap yang siap sampai prasyarat berikutnya.
npm run test:tender:cirebon --workspace=@automation/web -- --resume --headed
```

`--stage ppk` menjalankan satu tahap. `--resume` berhenti pada kegagalan/prasyarat yang belum lengkap. Runner memakai satu worker, tanpa retry Playwright. `--preflight` exit 2 bila konfigurasi awal belum siap; kesiapan tahap lain dilaporkan terpisah. `readyToStart=true` adalah pemeriksaan lokal, bukan hasil login atau E2E.

Manifest default: `packages/web-automation/spse/runtime/tender/cirebon-dishub-tender-new.json`. Terpisah dari paket Tender DLH lama dan semua manifest OAP. Manifest baru mengikat identitas akun, persona, satker RUP, tim dan mode UI; resume dengan profil berbeda ditolak. Lock dan `inFlight` melindungi run bersamaan serta hasil mutasi yang belum pasti. Tidak ada password di manifest.

Untuk preparation, isi `SPSE_TENDER_PREPARATION_SCHEDULE`, `SPSE_TENDER_PREPARATION_QUALIFICATION`, `SPSE_TENDER_REVIEW_INVITATION`, dan `SPSE_TENDER_REVIEW_MINUTES_DOCUMENT` sesuai panduan [README](README.md). Tahap sesudah pengumuman memerlukan `SPSE_TENDER_RECIPES` dengan locator/bukti dari inspeksi Tender. UI baru baru dipetakan untuk PPK dan assignment UKPBJ; tahap preparation berikutnya menunggu input QA yang sesuai dan tetap dihentikan preflight.

## Validasi 26 Oktober 2026

Preflight lokal untuk preset Cirebon berhasil: enam aktor internal tersedia, tiga akun Pokja berbeda, dan tiga akun penyedia Tender terkonfigurasi. Login QA penyedia 17 dan 18 terverifikasi sebagai perusahaan berbeda; akun 7 berhasil login sebagai BERSINAR JESSTIVE MANDIRI. Unit test: 262 lulus; lint file yang diubah: 0 error (ada peringatan deprecation plugin stylistic).

PPK login sebagai **Kota Cirebon / Dinas Perhubungan**; paket `01M5V1CNXMMY1XSFD84FAR0B34` menggunakan RUP 66517344. UKPBJ memilih Cirebon Pokja Trial dan mengirim pemberitahuan. Pokja menyimpan persiapan, jadwal, undangan/BA reviu, dan ketiga persetujuan. Pengumuman belum tersimpan karena server masih menganggap ada isian kurang. LDK yang terkunci menampilkan BG002 dan sebagian syarat administrasi, tetapi tidak ada syarat teknis yang dipilih. Run QA selanjutnya memilih SKP sebagai syarat teknis standar dan memverifikasi ID klasifikasi tersembunyi serta syarat terpilih sebelum mengunci persetujuan. Tahap setelah pengumuman juga belum memiliki adapter UI baru.
