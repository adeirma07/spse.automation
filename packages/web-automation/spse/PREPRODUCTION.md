# Preproduction — Juksung pasca Pokja

Target https://pengadaan-preproduction.eproc.dev/spse, UI legacy seperti stg2. Pilih profil `ENV=PREPRODUCTION`. Salin `.env.preproduction.example` menjadi `.env.preproduction` dan isi password. File lokal serta state autentikasi diabaikan Git. Profil menggantikan nilai SPSE deployment lain; override shell tetap berlaku. JSON endpoint publik tidak memuat kredensial.

## Paket dan aktor aktif

RUP **66836962**, Supervisi Pembangunan Bendungan Bener Kabupaten Purworejo Lanjutan (SYC); Kab. Purworejo; Jawa Tengah;1 Dokumen;1 Dokumen;NF;K;SYC. Satker **SNVT PEMBANGUNAN BENDUNGAN BBWS SERAYU OPAK**, Kementerian Pekerjaan Umum. Pagu Rp15.921.257.000; HPS QA Rp10.000.000.000. Metode Jasa Konsultansi Badan Usaha Konstruksi / Penunjukan Langsung / Pascakualifikasi.

Nama paket memakai `[QA][REZA][PreProd][JUKSUNG PASCA POKJA] - ` ditambah nama RUP lengkap. KBLI **47592**, **41012**, SBU **BG002**, dan kewajiban kepemilikan SBU telah diverifikasi setelah reload.

| Aktor | Akun |
| --- | --- |
| PPK | spsepreprod015@mailnesia.com |
| UKPBJ | spsepreprod021@mailnesia.com |
| Pokja 1 | spsepreprod034@mailnesia.com |
| Pokja 2 | spsepreprod035@mailnesia.com |
| Pokja 3 | spsepreprod036@mailnesia.com |
| Penyedia | spsepreprod056@mailnesia.com |

PPK memakai persona DIREKTORAT KESELAMATAN DAN KEBERLANJUTAN KONSTRUKSI. UKPBJ dipilih dengan nama tampilan `preprod spse`. Kelompok Pokja `Pokja Pemilihan PELAKSANAAN PRASARANA STRATEGIS RIAU KemenPU`. Penyedia **SENTOSA KARUNIA JAYA**. Nama tampilan ketiga Pokja sama; identitas persetujuan memakai ID server, bukan nama atau urutan baris.

Paket pengadaan `01M4YTD8P0NK56DBE1XK5R2X98`; persiapan PPK `01M4YTD8DV4CRMXVE9KNS7YZPQ`. Manifest khusus `outputs/preproduction-rup/pu-run/package.json`. Gunakan manifest ini untuk resume; jangan membuat ulang paket.

## Hasil pengujian 15 Oktober 2026

Flow 1–4 lulus. Flow 5 selesai dengan catatan HTTP 500 pada unduhan lampiran dan data uji historis. Flow 6 selesai dengan catatan HTTP 500 pada unduhan lampiran teknis/harga, sementara dokumen XLSX harga hasil sistem berhasil diunduh. Flow 7 evaluasi/pembuktian, Flow 8 negosiasi, Flow 9 tiga persetujuan pemenang, Flow 10 pengumuman/SPPBJ, Flow 11 draf/undangan, Flow 12 SSKK, Flow 13 SPP/SPMK, dan Flow 14 pencatatan pembayaran/BAP/BAST berhasil diverifikasi setelah reload.

Verifikasi tanda tangan PPK/penyedia gagal karena kontrol tanda tangan tidak ditemukan pada halaman paket, kontrak dan daftar e-Kontrak legacy. Status manifest tetap `FLOW11_CONTRACT_INVITATION_SENT`; F12–F14 memiliki checkpoint terpisah. **E2E penuh belum lulus.** Tidak ada pemajuan manual ke SIGNED/SELESAI.

Laporan terbaru: `outputs/preproduction-rup/pu-run/REPORT.md`. Langkah, input, expected/actual dan screenshot tiap tahap: `TEST-STEPS.md` dalam folder yang sama. Audit ketat: `strict-evidence-audit.json`.

## Menjalankan

```sh
ENV=PREPRODUCTION npm run test:spse:flow1-6 -- --preflight --to 3
ENV=PREPRODUCTION node packages/web-automation/scripts/run-spse-flow1-6.mjs --from 6 --to 6 --session 30 --manifest outputs/preproduction-rup/pu-run/package.json
ENV=PREPRODUCTION SPSE_ECONTRACT_COMBINED=true node packages/web-automation/scripts/run-spse-nine-stages.mjs --from-stage 3 --to-stage 9 --session 30 --manifest outputs/preproduction-rup/pu-run/package.json
```

Pilih `--from`/`--from-stage` sesuai status manifest; command merupakan contoh resume tahap, bukan instruksi menjalankan ulang paket yang sudah lebih maju. Runner memvalidasi host, status dan evidence prasyarat. Combined e-Kontrak mencakup draf → undangan → SSKK → SPP → pembayaran → verifikasi tanda tangan. Langkah existing identik diverifikasi tanpa upload atau pengiriman ulang. Jika data server berbeda, otomatisasi berhenti.

Sesi **30** terverifikasi pada UI legacy. Waktu sesi diambil dari jadwal paket. SPPBJ simulasi 20 Oktober, kontrak/SPP 21 Oktober, BAP/BAST 20 November 2026. `capturedAt` adalah waktu nyata screenshot, bukan waktu simulasi.

## Pengecualian bug unduhan

`SPSE_FLOW5_KNOWN_ATTACHMENT_500=true` hanya untuk kelanjutan Flow 5 paket ini di host preproduction. Unduhan tidak diuji ulang dan dicatat `NOT_RETESTED_KNOWN_DEFECT`; waktu validasi unduhan null. Kelanjutan mempertahankan enam pertanyaan tersimpan: lima contoh Reagent dari run awal dan satu pertanyaan PU. Jawaban atas contoh Reagent menandai ketidaksesuaian data uji.

`SPSE_ALLOW_KNOWN_DOWNLOAD_500=true` mencatat HTTP 500 yang benar-benar terjadi saat unduhan penawaran dan mengizinkan kelanjutan paket ini saja. Upload, status server, harga dan pemeriksaan hash yang berhasil diunduh tetap wajib lulus. Berkas gagal diunduh mencatat `downloadVerified=false`, `sha256=null`, `size=null`; metadata lokal dipisahkan. Log ada di `package.json.download-defects.jsonl` di sebelah manifest. Audit ketat tetap menolak klaim seluruh unduhan berhasil. Flag tidak mengatasi ketiadaan tombol tanda tangan.

## Screenshot dan trace

`SPSE_GUIDE_CAPTURE=true` merekam aksi, hasil verifikasi dan kegagalan. `SPSE_GUIDE_DIR` menentukan folder; `SPSE_TRACE_MODE=on` menyimpan trace. Playwright juga menyimpan video dan screenshot kegagalan. Trace merupakan artefak internal karena dapat memuat sesi atau URL bertanda tangan.

```sh
node packages/web-automation/scripts/build-spse-evidence-index.mjs outputs/preproduction-rup/pu-run/evidence
```

Indeks berisi 458 rekaman screenshot aksi/verifikasi/kegagalan saat dokumentasi ini diperbarui, termasuk percobaan lama yang gagal. Bukti terbaru setiap langkah dipilih di `TEST-STEPS.md`.

## Riwayat discovery

Akun Surabaya/Dinas Pendidikan tidak menemukan Juksung setelah pemeriksaan 312 satker pada 2025–2027. Laporan historis `outputs/preproduction-rup/ALL-SATKER-REPORT.md`. Akun PU 015 membuka 695 satker; 2.085 kombinasi satker/tahun menemukan 15 RUP Juksung pada lima satker, seluruhnya 2026. RUP 66836962 dipilih atas instruksi pengguna; profil aktif kini memakai akun PU.

## Paket baru untuk validasi upload/download

Paket PPK `01M4Z9W39V8T38EVXHMSE9SM00`, pengadaan `01M4Z9W3BBECKBWZVY7W8FMY9Y`, memakai RUP 66836962 dan akhiran nama `[DOWNLOAD VALIDATION 02]`. Manifest dan bukti terpisah di `outputs/preproduction-rup/download-validation-02/`. Sesi privat baru 31; hasil paket lama tidak ditimpa.

Aktifkan `SPSE_VALIDATE_UPLOAD_DOWNLOADS=true` dan arahkan `SPSE_DOWNLOAD_VALIDATION_REPORT` ke file JSONL baru. Setelah file tersimpan, pemeriksaan memakai tautan download asli dengan sesi aktor yang sedang login. HTTP harus 200, body tidak kosong, ukuran dan SHA-256 harus identik dengan fixture. Respons HTML dengan HTTP 200 tetap ditolak jika isinya berbeda. Endpoint final dicatat tanpa query/token.

Validasi baru mencakup dokumen persiapan PPK, Nota Dinas PPK, dokumen pemilihan dan BA Reviu, lampiran penjelasan serta SSKK. Verifikasi teknis/harga penyedia yang sudah ada tetap membandingkan ukuran dan hash. Coverage yang benar-benar telah dijalankan dicatat pada laporan paket baru; penambahan hook tidak berarti seluruh tahap telah lulus. Flag pengecualian HTTP 500 wajib `false` pada run ini.

Gunakan `SPSE_DRAFT_CHECKPOINT` opsional untuk merekam ID draft sebelum upload diperiksa, sehingga kegagalan unduhan tidak menyebabkan paket hilang dari catatan atau dibuat ulang. Konfigurasi Pokja dan verifikasi download dipisahkan agar pemeriksaan ulang tidak mengulangi konfigurasi yang sudah selesai.

Hasil paket baru: Flow 1–6 lulus tanpa pengecualian unduhan; 15 kategori pemeriksaan download final lulus. Laporan `outputs/preproduction-rup/download-validation-02/DOWNLOAD-RESULTS.md`, audit Flow 5/6, dan 291 rekaman screenshot tersedia. Hook SSKK belum diuji pada paket baru. Profil preproduction kini mengaktifkan validasi upload/download secara default; run lain tetap memerlukan manifest serta direktori evidence yang sesuai agar hasil tidak tercampur.
