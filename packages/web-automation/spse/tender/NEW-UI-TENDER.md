# Automation Tender UI Baru (SPSE v5)

Live run dilakukan pada 26 Oktober 2026 di `pengadaan.eproc.dev`, Mode Pelatihan kelas `QA_Reza`, menggunakan akun PPK yang sama dengan Non Tender.

## Hasil paket QA

- ID paket: `01M5V1CNXMMY1XSFD84FAR0B34`
- Nama paket aktif: `[QA Codex] Tender Automation - Revitalisasi Gapura Batas Kota (Tuparev)` (paket ini dibuat sebelum arahan penamaan; paket baru ditolak bila namanya memuat “Codex”)
- RUP: **66517344 — Revitalisasi Gapura Batas Kota (Tuparev)**, DINAS PEKERJAAN UMUM DAN TATA RUANG, TA 2026, Tender Pekerjaan Konstruksi
- Pagu RUP: Rp500.000.000; HPS QA: **Rp2.000.000**
- KBKI terpilih: **54 - 541**, “Jasa konstruksi umum untuk bangunan bukan tempat tinggal”
- Dokumen persiapan tersimpan: KAK/Spesifikasi, Rancangan Kontrak, dan Uraian Singkat; masing-masing satu PDF bertanda simulasi QA
- Kepala UKPBJ: **Vanya Nasyidah — Kota Cirebon**
- Nota Dinas PPK QA tersimpan dan pemberitahuan email berstatus **Sudah dikirim** pada 26 Oktober 2026 pukul 10:45 WIB. Status tetap terkirim setelah reload.
- Pokja terpilih: **Cirebon Pokja Trial**, anggota Zelaya Susanti, Agus Iswahyudi, dan Najwa Yuliarti; satker anggota Dinas Perhubungan.
- Nota Dinas Kepala UKPBJ simulasi QA diunggah terpisah dari Nota Dinas PPK. Email assignment ditampilkan sebagai **Sudah dikirim ke Cirebon Pokja Trial** pada 26 Oktober 2026 pukul 10:56 WIB.
- Kode Tender yang muncul di pemberitahuan: `01M5V1CNXMMY1XSFD84HKE9P94`.
- Afirmasi OAP tidak diaktifkan.

## Kontrol UI yang terverifikasi

Rencana Tender baru memakai React combobox `Satuan Kerja`, `Tahun Anggaran`, `Metode Pemilihan`, dan `Jenis Pengadaan`. RUP harus dicocokkan persis lewat Kode RUP; pemilihan lanjut menggunakan `choose-rup-submit` lalu `Ya, Lanjut`. Edit Tender memakai `/spse/paket/{id}/edit`, berbeda dari route Non Tender.

Langkah Data Paket memakai Nama Paket, Lokasi, `edit-data-paket-submit`, lalu `step=2`. HPS dibuka melalui `edit-paket-step2-hps-rincian-link` menuju `/spse/dokumen/{id}/hpsPpk`. Tabel lama `#tbl-rincian` menggunakan Handsontable; tombol KBKI menjalankan `doIt(row, 8)`. Pencarian deskripsi memerlukan event `input` dan endpoint UI `/spse/json/searchkbki`. Untuk gapura QA, deskripsi yang tersedia adalah “Jasa konstruksi umum untuk bangunan bukan tempat tinggal”. HPS disimpan dengan tombol Simpan lalu diverifikasi ulang setelah reload.

Dokumen persiapan memiliki trigger `edit-paket-step2-dokumen-list-specification-trigger`, `...-sskk-trigger`, dan `...-brief-description-trigger`; input masing-masing `dokumen-persiapan-SPECIFICATION-upload`, `dokumen-persiapan-SSKK-upload`, dan `dokumen-persiapan-BRIEF_DESCRIPTION-upload`. Dialog menampilkan tabel file dan tombol `#upload-document-btn`. Ketiga baris diverifikasi berstatus satu file “Sudah diunggah” setelah reload.

Pemberitahuan dibuka lewat `edit-paket-step2-selanjutnya`. Picker Kepala UKPBJ memakai `step3-executor-picker-trigger`, hasil kantor memakai `step3-executor-option-{id}`, dan aksi kirim memakai `step3-send-notification`. Nota Dinas diunggah melalui `#step3-nota-dinas-input` dan `#upload-document-btn`. Pesan email menampilkan nama penerima, kode RUP, kode Tender, pagu dan HPS; status kirim diverifikasi setelah reload.

Untuk UKPBJ, daftar paket menampilkan draft dengan ID yang sama. Langkah `edit?step=3&legacy=true` membuka picker Pokja melalui `/spse/paket/{id}/panitia`; tabel menampilkan Nomor SK, nama group, anggota, satker anggota, pemetaan, dan aksi Pilih. Ada dua group di tabel yang anggotanya sama, sehingga automation mencocokkan nama **Cirebon Pokja Trial** dan ketiga nama anggota, bukan memilih baris pertama. Setelah dipilih, halaman pemberitahuan React menggunakan input `#step3-nota-dinas-input`. Upload otomatis tersimpan; UI menampilkan nama file tersimpan dan nama berkas asal. `Kirim Email` membuka konfirmasi yang menyebut group dan Nota Dinas, kemudian status `Sudah dikirim ke Cirebon Pokja Trial` diverifikasi setelah reload.

## Automation dan resume

`pom/new-ui/tender.page.js` menangani PPK. `tender/assignment-new-ui.page.js` menangani pemilihan group Pokja exact, upload Nota Dinas UKPBJ, konfirmasi email, dan verifikasi setelah reload. `tests/e2e/tender-workflow.spec.js` memilih adapter berdasarkan `SPSE_UI_MODE`; preflight mengizinkan tahap PPK dan assignment pada UI baru.

```sh
SPSE_TENDER_SCENARIO=cirebon-dishub \
SPSE_TENDER_BASE_URL=https://pengadaan.eproc.dev/spse/ \
SPSE_UI_MODE=new npm run test:tender --workspace=@automation/web -- --status
```

Manifest aktif: `spse/runtime/tender/cirebon-dishub-tender-new.json`. Rekonsiliasi PPK setelah login baru menemukan tender berstatus **Tender Sedang Berjalan**, tahap **Pengumuman Pascakualifikasi**, kode `01M5V1CNXMMY1XSFD84HKE9P94`; pesan di halaman edit lama tidak mencerminkan status publik. Checkpoint pengumuman direkonsiliasi dari daftar PPK dan detail tender, bukan dikirim ulang.

Inspeksi read-only terhadap LDK memastikan SBU BG002 tersimpan dengan ID dan metadata yang benar, kualifikasi usaha Kecil, dan seluruh jadwal tersimpan. Syarat administrasi standar tampil sebagian terpilih, sementara semua syarat teknis tidak terpilih dan kontrol terkunci setelah persetujuan. Run baru menetapkan satu syarat teknis standar SKP dan memverifikasinya sebelum tiga persetujuan, untuk menguji apakah itu prasyarat yang hilang. Penyebab server belum membuka pengumuman belum terbukti sampai ada run baru.

Akun penyedia Tender QA dipisah dari profil OAP umum: 17, 18, dan 7. Ketiga akun berhasil mendaftar pada Tender setelah modal memverifikasi ID tender, nama paket, RUP, satker, serta Pakta Integritas; status masing-masing terlihat lagi setelah kembali ke Beranda. Tahap registration kini menjadi checkpoint native yang idempotent.

Checkpoint **Pemberian Penjelasan** selesai pada 26 Oktober: login Pokja 1 membuka detail dan forum Tender yang sama, forum mengembalikan HTTP 200 dan counter Pertanyaan/Penjelasan 0/0. Tidak ada pertanyaan atau jawaban yang dikirim. Adapter mempertahankan jam jika kelas QA sudah melewati batas jadwal.

Adapter kualifikasi native memilih data profil, memeriksa KSWP melalui `POST /spse/peserta_ambil_kswp`, mendeteksi lampiran yang sudah berada di daftar “Dokumen Belum Terkirim”, lalu membuka modal persetujuan dari `#save` dan mengirim melalui `#submit-kualifikasi`. Live detail provider 17 mengonfirmasi kualifikasi **Sudah dikirim**; manifest mencatat status yang sama untuk penyedia 18 dan 7. Tahap berikutnya `offer1`. Pengguna meminta flow SPSE v6 tanpa APENDO. Harga QA sudah ditetapkan Rp1.900.000 / Rp1.850.000 / Rp1.950.000. Namun live target yang ditentukan pengguna (`pengadaan.eproc.dev`) saat ini menampilkan judul/merek “INAPROC SPSE V5 [Latihan]”; tombol unggah menargetkan `/spse/lelang/{tenderId}/uploader`, yang sempat dibuka dengan GET read-only dan menampilkan heading “Apendo”. Tidak ada aksi UI pada halaman tersebut. Adapter penawaran v6, pembukaan, evaluasi, pembuktian, pemenang, sanggah, SPPBJ, e-Kontrak, dan TTE belum dijalankan.

Harga penawaran dibaca dari `SPSE_TENDER_PROVIDER_1_OFFER_PRICE`, `SPSE_TENDER_PROVIDER_2_OFFER_PRICE`, dan `SPSE_TENDER_PROVIDER_3_OFFER_PRICE`, dengan default QA yang telah disetujui di fixture. Probe read-only berhasil login sebagai provider 17, membuka detail Tender exact (HTTP 200), dan mengonfirmasi status kualifikasi. Tombol `Unggah Penawaran` mengarah ke `/spse/lelang/{tenderId}/uploader`; rute tersebut sempat dibuka dengan GET untuk memeriksa tampilan, yang berjudul “Apendo” dan berlogo SPSE V5 [Latihan]. Tidak ada klik/submit, unggah file, atau perubahan Tender. Jangan memakai route ini untuk flow v6 tanpa konfirmasi endpoint v6 yang benar. Tahap kontrak memerlukan `SPSE_TENDER_CONTRACT_NUMBER`, `SPSE_TENDER_CONTRACT_VALUE`, dan penandatangan QA berwenang yang menyelesaikan TTE melalui mekanisme resmi. Jangan klaim penawaran atau kontrak selesai sebelum status server memverifikasinya.

Pemeriksaan autentikasi terbaru juga menemukan akun PPK sempat masuk dengan persona **AKADEMI METROLOGI DAN INSTRUMENTASI**, yang tidak memiliki akses ke detail/edit paket Cirebon. Pakai pemeriksaan organisasi dan satker sebelum melanjutkan mutasi dengan PPK; jadwal publik tetap dapat dibaca. Kode login harus menolak persona yang tidak cocok, bukan melanjutkan dengan role yang hanya cocok jenisnya.
