# Penghambat pemrosesan penawaran dan TTE Tender QA

Pengujian 29 Oktober 2026 mengonfirmasi dua penawaran terkirim final dan satu
penawaran masih terhambat inisiasi TTE. Pengguna memilih mempertahankan skenario
tiga penyedia: pembukaan/evaluasi belum dilanjutkan dan penyedia pertama tidak
dicatat sebagai sukses.

## Kendala aktif penyedia pertama pukul 11:49 WIB

- Penyedia: ANGSAE BARU.
- Tender: `01M61PK8V7EYPTN1NX27D6100P`.
- Submission: `01M62ZT9YH6QXJT0306SQB8VM8`.
- Pemrosesan dokumen pukul 11:48:57 WIB mengembalikan `Job started successfully`.
- Inisiasi tanda tangan pukul 11:49:13 dan 11:49:30 WIB mengembalikan HTTP 200,
  `GenericError` / `InternalServerError`; URL penandatanganan tidak diterima.
- Request terakhir: `3LM1xhbxjxKlkUal0CToNeYnGub#a51f8dd3ae007a21-CGK`.
- Rekonsiliasi mengonfirmasi `WAITING_ESIGN`, bukan `SUBMITTED`.

Bukti tanpa kredensial dan URL penandatanganan:
[offer1-latest-service-failure.json](../../outputs/tender-e2e/offer1-latest-service-failure.json).

Penyedia kedua, ASI PUDJIASTUTI AVIATION, berhasil `SUBMITTED` pada 11:36 WIB;
penyedia ketiga, BERSINAR JESSTIVE MANDIRI, pada 11:56 WIB. Keduanya juga
menampilkan Sudah dikirim dan Lihat Penawaran setelah reload. Perbandingan ini
membuktikan integrasi TTE dapat selesai untuk dua akun pada paket yang sama,
tetapi belum membuktikan penyebab kegagalan akun pertama. Periksa exception
request di atas, data penandatangan/relasi akun Privy, dan dokumen submission
pertama sebelum mengulang transaksi. OTP belum diminta pada kegagalan pertama,
sehingga nilai OTP tidak menyelesaikan kendala inisiasi tersebut.

OTP QA lima digit yang dikonfirmasi pengguna diberikan melalui environment
run; tidak dijadikan fallback produksi.

## Riwayat pemrosesan pukul 10:01 WIB

- Environment: `https://pengadaan.eproc.dev/spse/`
- Tender: `01M61PK8V7EYPTN1NX27D6100P`
- Submission pada request: `01M62SN9B13CSD5244QESJH0S3`
- Operasi: `procurementTenderOfferProcess`
- Respons HTTP: `200`
- Hasil GraphQL: `GenericError`, kode `InternalServerError`
- Request ID: `3LLooOm5xWQ4P3TYaGwkLYUdXkR#a51eef727b5d4f19-CGK`
- Pesan: `Terjadi kesalahan pada server. Silakan coba lagi beberapa saat atau hubungi LPSE Support.`

Rekonsiliasi sesudah run, pukul 10:04:59 WIB, mengonfirmasi status `NONE` dan
submission ID null. Manifest tetap 12 tahap valid, berikutnya `offer1`;
error disimpan dalam riwayat rekonsiliasi. Proses belum mencapai Privy pada run ini.

Respons terpilih: [guide-signing-failure.json](../../outputs/tender-e2e/guide-signing-failure.json).
Screenshot UI: [error Ajukan Penawaran](../../outputs/tender-e2e/guide-live-run/6ddb1b7428c8db05dfa6afb9a4dfce97ba952a42.png).

Kode memeriksa error layanan pada pemrosesan dan inisiasi tanda tangan.
Penelusuran backend perlu mencakup kedua operasi. Perbaikan matcher tombol
Privy dan callback SPSE sudah lulus empat regresi browser lokal; keberhasilan
integrasi provider QA saat itu belum dapat divalidasi karena kegagalan ini.

## Riwayat kendala inisiasi TTE pukul 03:28 WIB

- Environment: `https://pengadaan.eproc.dev/spse/`
- Tender: `01M61PK8V7EYPTN1NX27D6100P`
- Submission: `01M6234MD7G5ZTACGRCBM8M0K0`
- Operasi: `procurementTenderOfferInitiateSign`
- Respons HTTP: `200`
- Hasil GraphQL: `GenericError`, kode `InternalServerError`
- Request ID: `3LL31w3Xlns47VcfBD5iboAviCq#a51cafebed03b596-CGK`

Input dari UI yang gagal:

```json
{
  "tenderId": "01M61PK8V7EYPTN1NX27D6100P",
  "submissionId": "01M6234MD7G5ZTACGRCBM8M0K0",
  "docType": "TECHNICAL_ADMINISTRATION_PRICE",
  "coordX": 263,
  "coordY": 319,
  "signPage": 3
}
```

Pesan server: `Terjadi kesalahan pada server. Silakan coba lagi beberapa saat atau hubungi LPSE Support.`
Tidak ada URL penandatanganan yang berhasil diterima. Error ini terjadi sebelum
automation dapat menyelesaikan alur pada tab provider TTE.

Evidence terpilih tanpa cookie, kredensial, OTP, dan URL bertoken:
[`signing-blocker-latest.json`](../../outputs/tender-e2e/signing-blocker-latest.json).

## Pembanding penyedia kedua

Percobaan UI pada penyedia kedua berlangsung pada 29 Oktober 2026 pukul
03:36–03:40 WIB dan dihentikan oleh batas waktu diagnostik empat menit.
Percobaan ini tidak menghasilkan bukti respons inisiasi TTE, sehingga belum
membuktikan error yang sama pada akun kedua. Manifest utama tidak berubah dan
checkpoint tidak dilanjutkan. Laporan:
[`provider2-probe.json`](../../outputs/tender-e2e/provider2-probe.json).

Pembacaan server setelah percobaan, pukul 03:42 WIB, mengonfirmasi penyedia
kedua berstatus `WAITING_ESIGN`, submission `01M623Q4Y6H50EV9SN3C1CZ1FG`.
Ini belum `SUBMITTED`. Pemeriksaan dilakukan tanpa mengirim ulang penawaran dan
memastikan manifest utama tetap sama. Bukti:
[`provider2-status.json`](../../outputs/tender-e2e/provider2-status.json).

## Penelusuran yang diperlukan pada backend

Temukan request ID di log resolver/API gateway, lalu ikuti exception dan
panggilan ke layanan TTE. Periksa status pemrosesan submission/receipt, respons
integrasi provider TTE, dan konfigurasi environment sandbox yang digunakan.
Data browser belum cukup untuk menentukan komponen backend yang menyebabkan
exception tersebut; konfigurasi maupun gangguan provider belum dapat dipastikan.

Repository automation tidak menyediakan source resolver atau akses log layanan.
Lokasi repository backend atau akses observabilitas QA diperlukan untuk
memperbaiki penyebabnya. Tidak ada tiket atau pesan eksternal yang dikirim.

## Melanjutkan pengujian setelah perbaikan layanan

Jalankan dari root repository:

```sh
npm run test:tender:cirebon --workspace=@automation/web -- --reconcile
npm run test:tender:cirebon --workspace=@automation/web -- --stage offer1
```

Rekonsiliasi harus memeriksa server terlebih dahulu. Jangan mengedit completed
secara manual. Penawaran baru dianggap selesai jika status UI terkirim dan
query server mengembalikan `SUBMITTED`. Jika ID final null seperti pada dua
penyedia yang berhasil, UI setelah reload harus terkirim final dan tautan
Lihat Penawaran harus tersedia. ID tidak boleh diisi dengan nilai lama/contoh.
