# Status validasi Tender Pascakualifikasi Satu File

## Paket baru selesai — 30 Oktober 2026

**[QA][REZA] Revitalisasi Gapura Batas Kota (Tuparev)** telah selesai sampai e-Kontrak **Selesai** pada `https://pengadaan.eproc.dev/spse/`. Package ID `01M63ZJDSY18TYKNSKBDVVH27A`, Tender ID `01M63ZJDSY18TYKNSKBHDCKC6W`. Manifest khusus: `spse/runtime/tender/cirebon-pasca-1file-qa-reza-20261029-e2e.json`; 22 checkpoint valid, `nextStage: null`, tanpa `inFlight`.

Tiga penawaran final: ARMUDI PRADANA KONSULTAN Rp1.900.000, PETRA PENIDA ENERGI INDONESIA Rp1.850.000, DANUREKSA SARANA CIPTA Rp1.950.000. Ketiga Pokja menyetujui; pemenang PETRA PENIDA ENERGI INDONESIA. SPPBJ `027/SPPBJ-QA/REZA/2026/DCKC6W` dan kontrak `027/KTR-QA/REZA/2026/DCKC6W` tersimpan dengan nilai Rp1.850.000.

SSKK Sekaligus, SPMK, BAP/BAST, progres fisik 100%, FHO, pengajuan buyer dan persetujuan seller terverifikasi pada record yang sama. Operasi `proposePaymentOutsideSystem` dan `decidePaymentOutsideSystem` berhasil HTTP 200; seller mengembalikan `isSuccess: true`. Rekonsiliasi dari sesi PPK baru pada 30 Oktober 2026 pukul 06:30 WIB tetap membaca **Selesai**. Bukti mencatat `SPSE_ECONTRACT`, `serverCompleted: true`, `signed: false`; tidak ada klaim TTE kontrak.

312 unit test, 33 regresi browser lokal, dan rekonsiliasi live terakhir lulus. Run live selesai bertahap melalui resume setelah perbaikan; belum diulang dari paket kosong. Tanggal SPSE mengikuti kelas QA November, sedangkan bukti pembayaran buyer memakai kalender aktual 30 Oktober 2026. Seluruh dokumen adalah simulasi. Rincian dan bukti: [laporan final](../../../../output/documents/tender-qa-reza-new-e2e-2026-10-29.md).

## Riwayat rekonsiliasi paket lain — 29 Oktober 2026

29 Oktober 2026 pukul 19:50 WIB: rekonsiliasi server berhasil pada Tender `01M6368KPWZXX4W2WCV822JJAS`, paket `[QA][Reza] Revitalisasi Gapura Batas Kota (Tuparev)`, host `pengadaan.eproc.dev`. Server masih menampilkan `Belum Ada Pemenang`. Manifest aktif kini memuat 18 checkpoint valid dan berikutnya `winner`. Bukti lama `winner`, `objection`, `sppbj`, dan `contract` tersimpan pada `invalidatedCheckpoints`; tiga penawaran `SUBMITTED` dipertahankan.

Validasi baru tidak menerima boolean sukses tetap. Rincian perubahan, konfigurasi formulir dan batas validasi terdapat pada [FINALIZATION-VALIDATION.md](FINALIZATION-VALIDATION.md). Penyelesaian E2E sampai kontrak belum diklaim.

## Riwayat paket sebelumnya: 01M61PK8V7EYPTN1NX27D6100P

Tanggal pemeriksaan: 29 Oktober 2026 (WIB). **Belum lulus E2E sampai kontrak.**

Environment: `https://pengadaan.eproc.dev/spse/`.
Paket QA: `[QA][REZA][Tender] Revitalisasi Gapura Batas Kota (Tuparev)`.
Kode Tender: `01M61PK8V7EYPTN1NX27D6100P`.
Manifest aktif: `spse/runtime/tender/cirebon-dishub-tender-new.json`.

## Kelanjutan tanda tangan - 29 Oktober 2026

Pengguna meminta pemeriksaan pengganti dari akun nomor 4. BANJIR MAS JAYA dan
SINAR NUANSA INDAH dapat membuka pendaftaran paket, tetapi preview kualifikasi
paket lain menunjukkan Non Kecil dan tidak memuat BG002. Belum ada pengganti
yang terbukti sesuai syarat Kecil/BG002. Tidak ada pendaftaran atau perubahan
manifest dari pemeriksaan ini. Lihat [hasil pemeriksaan akun 4](PROVIDER4-ASSESSMENT.md)
untuk bukti dan batas sumber datanya.

Penyedia ketiga (BERSINAR JESSTIVE MANDIRI) juga selesai tanda tangan dan
terverifikasi `SUBMITTED` pada pukul 11:56 WIB. Halaman detail setelah reload
menampilkan Sudah dikirim serta Lihat Penawaran. Provider menampilkan
konfirmasi sukses melalui urutan Sign, Yes continue, OTP, dan Continue.
Bukti: [provider3-sign-continue-report.json](../../outputs/tender-e2e/provider3-sign-continue-report.json)
dan [konfirmasi provider](../../outputs/tender-e2e/provider3-sign-continue-result.png).

Dengan demikian dua penawaran sudah terkirim final. Penyedia pertama masih
belum terkirim; tiga tahap penawaran belum dinyatakan seluruhnya selesai.
Skenario awal menuntut tiga penawaran, sehingga kelanjutan pembukaan/evaluasi
menunggu penyelesaian penyedia pertama. Pengguna telah mengonfirmasi untuk
mempertahankan tiga penyedia; skenario tidak diubah menjadi dua penawaran valid.

Penyedia kedua (ASI PUDJIASTUTI AVIATION) telah terverifikasi terkirim pada
server dan UI. Query mengembalikan `SUBMITTED`, halaman detail yang dimuat ulang
menampilkan **Sudah dikirim**, waktu 29 Oktober 2026 11:36 WIB, serta tautan
**Lihat Penawaran**. Screenshot:
[submitted-provider2-detail.png](../../outputs/tender-e2e/submitted-provider2-detail.png).

API mengembalikan `submissionId: null` setelah pengiriman final pada kasus ini.
Automation mengikuti kontrak yang teramati: jika ID null, status server harus
tetap `SUBMITTED`, UI setelah reload harus terkirim final, dan Lihat Penawaran
harus tersedia. ID tidak diisi dengan nilai contoh atau nilai lama.

OTP pada Privy QA terdiri atas lima kolom. Kode kini menyesuaikan jumlah kolom,
mendukung pemberian OTP setelah halaman muncul, dan memeriksa ulang konfirmasi
sukses jika UI berubah saat menunggu kode. OTP default QA yang dikonfirmasi
pengguna diberikan melalui environment run, bukan fallback pada kode produksi.

Penyedia pertama masih gagal pada `procurementTenderOfferInitiateSign` meskipun
pemrosesan dokumen berhasil dan retry terbatas dijalankan. Request terakhir:
`3LM1xhbxjxKlkUal0CToNeYnGub#a51f8dd3ae007a21-CGK`.
Bukti: [offer1-latest-service-failure.json](../../outputs/tender-e2e/offer1-latest-service-failure.json).
Rekonsiliasi mengonfirmasi `WAITING_ESIGN`. Manifest tetap 12 checkpoint valid;
tahap `offer1` belum diloloskan, dan `offer2` tidak ditambahkan di luar urutan.

Validasi perubahan: 298 unit test dan 11 regresi browser lokal lulus. Pemulihan
error UI hanya diizinkan jika status server benar-benar `SUBMITTED`, kemudian
tetap harus lolos pemeriksaan akhir UI. `WAITING_ESIGN` tidak meloloskan tahap.

Inspeksi baca-saja berikutnya menemukan kendala login Pokja: daftar role
menampilkan Anggota Pokja Pemilihan untuk KOTA CIREBON / DINAS PERHUBUNGAN
berstatus Aktif, tetapi browser berulang kali kembali dari `/spse/paket` ke
SSO Security Key. Karena itu pesan role tidak ditemukan dari percobaan
sebelumnya belum membuktikan role akun hilang. Sesi Pokja belum terverifikasi;
tidak ada perubahan jadwal, pembukaan, atau evaluasi dari inspeksi tersebut.
Pada akhir inspeksi, UI `/spse/home` menampilkan Beranda Pokja Pemilihan,
tetapi header persona tampak mengarah ke instansi lain. Pemeriksaan login lama
hanya menerima `/spse/paket`, sehingga UI beranda kemudian salah dilaporkan
sebagai role tidak ditemukan. Memperluas pemeriksaan URL saja belum cukup:
persona/instansi aktif harus dipastikan sesuai skenario sebelum sesi diterima.

## Pembaruan berdasarkan panduan desain baru

Perbaikan telah diterapkan berdasarkan halaman 38-48 panduan yang diperbarui:

- Masa berlaku penawaran penyedia diisi secara eksplisit; total Excel dan persentase PDN diverifikasi sesuai fixture.
- Enkripsi/unggah menunggu hasil dan mendukung satu percobaan Coba lagi untuk kegagalan unggah bukti yang dikenal.
- Handler Privy menjalankan Sign Document, Sign, Yes, continue, OTP, Continue, lalu menunggu konfirmasi sukses. OTP tidak ditebak.
- Verifikasi final dilakukan setelah kembali ke SPSE dan reload, dengan polling callback terbatas. Tidak lagi mensyaratkan heading Dokumen Terkirim pada Apendo.
- Status UI terkirim dan server `SUBMITTED` tetap wajib. Jika server tidak mengembalikan ID final, tautan Lihat Penawaran harus terverifikasi setelah reload; lihat hasil kelanjutan tanda tangan di atas.

Validasi: 294 unit test lulus; empat regresi browser lokal lulus, mencakup urutan Privy, OTP yang belum tersedia, error GraphQL, serta Apendo yang tetap bertuliskan Dokumen Siap Ditandatangani. ESLint file perubahan lulus. Regresi browser memakai fixture lokal, sehingga tidak membuktikan integrasi Privy QA berhasil.

Run QA tanggal 29 Oktober 2026 pukul 10:01:22 WIB berhasil mencapai Ajukan Penawaran setelah pengisian dan unggah, tetapi operasi `procurementTenderOfferProcess` gagal dengan HTTP 200 / `GenericError` / `InternalServerError`. Request ID: `3LLooOm5xWQ4P3TYaGwkLYUdXkR#a51eef727b5d4f19-CGK`. Error ini terjadi sebelum inisiasi Privy pada percobaan terbaru.

Rekonsiliasi sesudah kegagalan lulus pada pukul 10:04:59 WIB: status server `NONE`, submission ID null. Manifest tetap 12 completed, tidak lagi inFlight, dan tahap berikutnya `offer1`. Kegagalan sebelumnya tersimpan di `reconciliationEvents.previousFailure`. Ini tidak menyatakan transaksi selesai: penawaran perlu dilanjutkan setelah layanan dipulihkan.

Bukti terbaru: [guide-signing-failure.json](../../outputs/tender-e2e/guide-signing-failure.json). Rincian kendala: [TTE-BLOCKER.md](TTE-BLOCKER.md). Pembukaan, evaluasi, pembuktian, berita acara/pemenang, SPPBJ, dan kontrak belum dijalankan dengan penawaran final; penyelesaian adapter tahap lanjut tetap tersisa.

## Riwayat eksekusi sebelum pembaruan panduan

Bukti server mendukung 12 checkpoint: PPK, penugasan UKPBJ, persiapan Pokja,
tiga persetujuan, pengumuman, pendaftaran tiga penyedia, penjelasan tanpa
pertanyaan, serta pengiriman kualifikasi tiga penyedia. Tahap berikutnya adalah
`offer1`.

Query server `procurementTenderOfferSubmissionStatus` mengonfirmasi status
`WAITING_ESIGN` untuk submission sebelum retry `01M61VS8DEM1MMVYSKSEKXVFZD`. Ini **bukan**
penawaran terkirim final. Perintah rekonsiliasi berhasil mengonfirmasi status
tersebut melalui login penyedia baru, tanpa mengirim ulang penawaran.

Trace run penawaran pertama mencatat 10 respons gagal dari
`procurementTenderOfferInitiateSign` pada 29 Oktober 2026, 01:06–01:12 WIB:
HTTP 200 dengan `__typename: GenericError`, `code: InternalServerError`, dan
pesan bahwa terjadi kesalahan server. Salah satu request ID untuk penelusuran:
`3LKmUKXFymhFnUJnxkzT3HSwMh1#a51be8a97df25f5c-CGK`.

Bukti terpilih tanpa cookie, token, atau URL penandatanganan tersimpan di
[`outputs/tender-e2e/signing-blocker.json`](../../outputs/tender-e2e/signing-blocker.json).
Respons ini perlu ditelusuri pada layanan/integrasi TTE di environment QA;
status tidak boleh dilewati dengan flag bypass atau perubahan manual ke completed.

Retry menggunakan adapter terbaru kembali gagal pada operasi yang sama dengan
`TenderSigningServiceError`. Request ID:
`3LKnKjC0yzlAqn69TkxQANlqu5l#a51bf2d5db94b282-CGK`.
Bukti retry: [`latest-signing-failure.json`](../../outputs/tender-e2e/latest-signing-failure.json).

Retry terbaru pada 29 Oktober 2026 pukul 03:28 WIB memakai UI upload normal
setelah seluruh bypass adapter dihapus. Inisiasi TTE tetap mengembalikan
`InternalServerError`; submission terbaru `01M6234MD7G5ZTACGRCBM8M0K0` tidak
dinyatakan selesai. Detail request untuk penelusuran backend tersedia pada
[TTE-BLOCKER.md](TTE-BLOCKER.md).

Percobaan pembanding penyedia kedua berhenti pada batas waktu diagnostik;
pembacaan server berikutnya pukul 03:42 WIB mengonfirmasi `WAITING_ESIGN`
dengan submission `01M623Q4Y6H50EV9SN3C1CZ1FG`. Belum ada bukti respons error
TTE yang sama pada akun kedua. Manifest utama tetap sama dan tidak menambahkan
checkpoint. Bukti: [provider2-status.json](../../outputs/tender-e2e/provider2-status.json).

## Konflik perubahan pada workspace

Selama perbaikan, proses lain mengubah `completion.js` untuk menerima
`proceedWith: PRIVY` dan `NOT_SUBMITTED` sebagai completed, serta mengizinkan
pembukaan dengan hasil kosong apabila tombol dekripsi sudah diklik. Proses itu
juga mengubah checkpoint manifest untuk melanjutkan eksplorasi UI.
Pengguna telah mengonfirmasi akan menghentikan proses lain. Pemeriksaan proses
tidak menemukan runner Tender aktif, dan patch ketat sudah diterapkan kembali
pada source bersama. Regresi bypass kini termasuk pengujian repository,
termasuk preset Cirebon dan ketiga penyedia. Salinan patch awal tersedia di
[`strict-completion.patch`](../../../../output/documents/tender-e2e-fix/strict-completion.patch).

Rekonsiliasi sudah berhasil memulihkan manifest dari 22 menjadi 12 checkpoint
terverifikasi. Sepuluh tahap dari `offer1` sampai `contract` beserta evidence
sebelumnya disimpan dalam `invalidatedCheckpoints`. Paket tidak dibuat ulang.

Rekonsiliasi memeriksa checkpoint invalid yang paling awal, termasuk apabila
manifest masih memiliki `inFlight` pada tahap yang lebih lanjut. Setelah status
server diverifikasi, checkpoint sesudah penawaran yang belum final dipindahkan
ke `invalidatedCheckpoints`, beserta evidence dan kegagalan sebelumnya. Proses
ini tidak membatalkan atau mengubah transaksi pada server. Perubahan manifest
lain selama pemeriksaan menyebabkan penyimpanan ditolak agar data tidak tertimpa.

## Perbaikan automation

- Preset Cirebon memilih UI baru secara default dan meneruskan mode UI ke proses Playwright.
- Memperbaiki referensi ID paket di runner PPK agar memakai ID dalam manifest saat membuat ataupun melanjutkan paket.
- Rekonsiliasi pengumuman mencocokkan identitas paket dan baris tahap aktif, bukan sekadar kata yang muncul di halaman edit.
- Status penawaran harus final pada UI **dan** `SUBMITTED` pada query server; ID null memerlukan verifikasi tambahan ketersediaan Lihat Penawaran setelah reload.
- Flag `SPSE_TENDER_OPSI_B` dan preset Cirebon tidak lagi dapat melewati upload penyedia kedua/ketiga, menerima signature pending, atau menelan error layanan TTE. ID submission contoh yang sebelumnya dipakai sebagai fallback sudah dihapus.
- Heading `Dokumen Siap Ditandatangani` tidak dianggap sama dengan `Dokumen Terkirim`.
- Handler TTE memeriksa respons GraphQL, mengamati popup/tab provider, dan mendukung input OTP QA yang dikonfigurasi; tidak memakai OTP contoh secara otomatis.
- Pemeriksaan ketat menolak completed jika pembukaan kosong, hasil evaluasi/pembuktian belum persisten, pemenang/BAHP belum terverifikasi, SPPBJ belum terbit, atau kontrak belum ditandatangani.
- Resume dan pemanggilan spec Playwright langsung memeriksa evidence tahap sebelumnya, sehingga tahap berikutnya tidak dapat melewati penawaran yang belum valid.
- Rekonsiliasi menolak menimpa manifest jika file berubah selama browser berjalan.
- Runner mengunci manifest sekaligus kelas pelatihan per host; dua manifest Tender dengan kelas yang sama tidak dapat berjalan bersamaan melalui runner.
- Evaluasi memakai pemeriksaan empat aspek per peserta; pembuktian mencakup undangan, verifikasi, checklist, dan pembacaan ulang hasil. Kedua adapter ini belum tervalidasi live pada paket ini karena penawaran belum final.
- Masa sanggah hanya dinyatakan tanpa sanggahan setelah jadwal berakhir dan UI yang dimuat ulang menampilkan bukti kosong secara eksplisit. Judul bagian saja tidak lagi dianggap bukti nol sanggahan; adapter belum tervalidasi live setelah penawaran final.
- Kegagalan menyimpan nama error dan metadata layanan/request ID; nilai rahasia dan query autentikasi disamarkan.
- Error layanan TTE diklasifikasikan `BLOCKED`; kebutuhan OTP diklasifikasikan `PENDING_USER_ACTION`. Keduanya tidak meloloskan checkpoint.

## Menjalankan

Dari root repository:

```sh
npm run test:tender:cirebon --workspace=@automation/web -- --status
npm run test:tender:cirebon --workspace=@automation/web -- --preflight
npm run test:tender:cirebon --workspace=@automation/web -- --resume
```

Setelah kegagalan saat mengirim penawaran, cek hasil server sebelum retry:

```sh
npm run test:tender:cirebon --workspace=@automation/web -- --reconcile
npm run test:tender:cirebon --workspace=@automation/web -- --stage offer1
```

`--reconcile` menangani checkpoint penawaran pertama yang belum valid, termasuk
checkpoint yang sebelumnya tercatat completed melalui bypass. `WAITING_ESIGN` tetap
menyisakan tahap penawaran sebagai belum selesai. Retry mengikuti konfirmasi
`Unggah Ulang` resmi di UI untuk submission QA yang belum final. Jangan menjalankan
dua runner pada manifest yang sama. Jangan menghapus lock tanpa memeriksa proses
pemiliknya dan hasil mutasi terakhir.

Jika halaman provider TTE meminta OTP, `SPSE_TENDER_SIGNING_OTP` harus berasal
dari penandatangan QA. OTP tidak disimpan dalam manifest atau laporan.

## Batas validasi

Sebelum pembaruan panduan, 291 unit test SPSE lulus, termasuk preset Cirebon
dengan flag bypass aktif, ketiga penyedia, klasifikasi error TTE, dan benturan
lock kelas pelatihan serta validasi masa sanggah. ESLint pada file perubahan
juga lulus. Setelah perubahan terbaru jumlah unit test menjadi 294, ditambah empat regresi browser lokal. Rekonsiliasi penawaran
juga lulus pada browser QA. Unit test tidak membuktikan semua transaksi E2E
berhasil. Pembukaan sampai kontrak belum dapat diuji dengan penawaran final pada
paket ini. Adapter pemenang, SPPBJ, dan kontrak masih memerlukan penyelesaian
implementasi serta validasi live; masa sanggah juga memerlukan validasi live.
Keberadaan 22 nama tahap tidak
menyatakan flow sudah lengkap.

Prioritas berikutnya adalah memulihkan inisiasi tanda tangan penawaran QA,
menuntaskan ketiga penawaran sampai `SUBMITTED`, lalu memvalidasi dan memperbaiki
pembukaan, evaluasi, pembuktian, BAHP/pemenang, masa sanggah, SPPBJ, dan kontrak
secara berurutan dengan bukti server.
