# Flow Tender Kota Cirebon

**Hasil terbaru (30 Oktober 2026):** paket **[QA][REZA] Revitalisasi Gapura Batas Kota (Tuparev)**, Tender `01M63ZJDSY18TYKNSKBHDCKC6W`, selesai sampai e-Kontrak **Selesai** pada `pengadaan.eproc.dev`. Manifest khusus `spse/runtime/tender/cirebon-pasca-1file-qa-reza-20261029-e2e.json` memiliki **22/22 checkpoint**, `nextStage: null`, tanpa `inFlight`. Pemenang PETRA PENIDA ENERGI INDONESIA; nilai kontrak Rp1.850.000. Status dan detail kontrak terverifikasi ulang dari sesi PPK baru. Lihat [laporan run QA](../../../../output/documents/tender-qa-reza-new-e2e-2026-10-29.md) dan [validasi tahap akhir](FINALIZATION-VALIDATION.md).

Run ini memakai alur e-Kontrak SPSE: SSKK, SPMK, BAP/BAST, progres fisik, FHO, pengajuan pembayaran uji dan persetujuan penyedia. Bukti final mencatat `completionMode: SPSE_ECONTRACT`, `serverCompleted: true`, `signed: false`; status selesai tidak dianggap bukti TTE kontrak. Tiga penawaran penyedia telah terkirim final. Validasi lokal: 312 unit test dan 33 regresi browser lulus. Eksekusi live selesai melalui kelanjutan checkpoint setelah perbaikan; belum ada pengulangan kedua dari paket kosong.

Manifest default dan catatan DLH berikut merupakan riwayat paket lain. Perintah tanpa override manifest tidak menunjuk otomatis ke paket QA yang baru selesai.

**Skenario baru 26 Oktober 2026:** [Tender Kota Cirebon / Dinas Perhubungan dengan akun bersama OAP/Non Tender](CIREBON-DISHUB.md). Gunakan `npm run test:tender:cirebon --workspace=@automation/web -- --preflight` dari root. Skenario baru memakai manifest terpisah; catatan historis DLH di bawah tetap merujuk paket lama.

Status: **PPK dan approval KUPPBJ selesai; belum end-to-end**. RUP 66962973 — Pembangunan Sistem Pengendalian dan Penyaluran Lindi, TA 2026, DINAS LINGKUNGAN HIDUP. Paket `01M1SBJAW19V955H30R71SVXAD` tersimpan pada pengadaan.eproc.dev. Manifest mencatat `completed: ["ppk", "assignment"]`, berikutnya `preparation` oleh Pokja. Kode Tender `01M1SBJAY5H28SFE1NPDG9CD6N`. Jangan membuat ulang paket atau mengirim ulang pemberitahuan KUPPBJ. Tahap preparation–contract belum terimplementasi penuh.

Konfigurasi utama berada di `../fixtures/data/tender-workflow.data.js`: akun, instansi, satker, tim Pokja, RUP, dokumen, parameter pemilihan, penawaran, kontrak, dan retry dua jam. Password tetap di `.env` lokal. Nilai `null` menandakan data belum tersedia, bukan langkah yang boleh dianggap lulus.

Preset `cirebon-dishub` memakai `https://pengadaan.eproc.dev/spse/` untuk seluruh peran sesuai arahan pengguna; preset legacy tetap memiliki host lama. Identitas paket dan peran wajib diverifikasi sebelum mutasi.

Runner `--resume` melanjutkan tahap berikutnya secara serial, menyimpan waktu retry dua jam setelah kegagalan runtime, dan menolak run bersamaan melalui lock. Ia tidak menjalankan daemon atau mereset kuota Codex. Jadwal heartbeat dua jam **aktif**: pengguna menyetujui pengalihan automation PP lama menjadi kelanjutan Tender pada thread ini. Automation melanjutkan pengembangan dan validasi dari checkpoint; tetap memerlukan kuota Codex yang tersedia dan tidak menjamin setiap percobaan akan berhasil. Tidak ada reset kredit yang dipakai.

## Menjalankan

Dari root repository:

```sh
npm run test:tender --workspace=@automation/web -- --status
npm run test:tender --workspace=@automation/web -- --resume
npm run test:tender --workspace=@automation/web -- --list
npm run test:tender --workspace=@automation/web -- --stage ppk
npm run test:tender --workspace=@automation/web -- --stage assignment
```

`--stage` menjalankan satu tahap; `--resume` melanjutkan semua tahap yang siap dan berhenti pada prasyarat yang belum terpenuhi. Tidak ada retry otomatis atau penggantian jam server. Tahap penawaran, pembukaan dan sanggah harus memenuhi jadwal nyata di server. Pengumuman, notifikasi dan persetujuan adalah mutasi jika tahap terkait dijalankan.

Konfigurasi `.env`:

- `SPSE_TENDER_PROVIDER_USERNAME/PASSWORD`, `SPSE_TENDER_PROVIDER_2_USERNAME/PASSWORD`, `SPSE_TENDER_PROVIDER_3_USERNAME/PASSWORD`: akun Tender terpisah dari profil OAP umum; konfigurasi lokal memakai akun 17, 18, dan 7. Jika nama perusahaan tidak ditentukan, login memilih perusahaan aktif secara deterministik. Profil OAP umum `SPSE_PROVIDER_*` tidak berubah.
- `SPSE_TENDER_PASSWORD`: password bersama akun internal (sudah diisi lokal).
- `SPSE_TENDER_PROVIDER_PASSWORD`: password penyedia (sudah diisi lokal).
- `SPSE_TENDER_KUPPBJ_DISPLAY_NAME`: `Vanya` (sudah diisi lokal).
- `SPSE_TENDER_PROVIDER_DISPLAY_NAME`: `ANGSAE BARU` (sudah diisi lokal).
- `SPSE_TENDER_POKJA_NAME`: `Cirebon Pokja Trial` (pilihan tim dikonfirmasi pengguna; Zelaya Susanti adalah anggota).
- `SPSE_TENDER_PREPARATION_DOCUMENT` / `SPSE_TENDER_NOTA_DINAS_DOCUMENT`: override path dokumen PPK, relatif ke packages/web-automation atau absolut.
- `SPSE_TENDER_RUP_ID`: default `66962973`; dicocokkan dengan kode pada tabel.
- `SPSE_TENDER_RUP_NAME`: nama atau kode RUP tujuan, opsional; jika kosong memakai urutan RUP.
- `SPSE_TENDER_YEAR`: default tahun berjalan; `SPSE_TENDER_RUP_INDEX`: default 1.
- `SPSE_TENDER_MANIFEST`: default `spse/runtime/tender/cirebon-dishub-tender.json` relatif ke packages/web-automation.
- `SPSE_TENDER_RECIPES`: path JSON aksi UI tahap lanjutan.
- `SPSE_TENDER_REVIEW_MINUTES_DOCUMENT`: path BA hasil reviu Pokja; wajib untuk menyelesaikan preparation.
- `SPSE_TENDER_PREPARATION_SCHEDULE`: JSON object dengan `ranges` berisi tepat 12 objek `{start,end}` dalam format `DD-MM-YYYY HH:mm`; tambahkan `trainingSessionId` dan `sessionLeadMinutes` bila jam sesi QA perlu disejajarkan otomatis sebelum tahap pertama.
- `SPSE_TENDER_PREPARATION_QUALIFICATION`: JSON kualifikasi `{source,query,classification,administrativeIndexes,technicalIndexes}`.
- `SPSE_TENDER_REVIEW_INVITATION`: JSON undangan reviu `{start,end,place,bring,attendees}`.

RUP Tender harus sudah terumumkan di SiRUP. PPK memakai `hpsItems` dan `documents.preparation` / `documents.notaDinasPpk` dari fixture Tender terpusat (default dua item HPS/KBKI dan PDF dummy); perlu diganti dengan HPS, lokasi, jenis kontrak dan dokumen skenario sebenarnya sebelum menjalankan pengadaan yang dituju. Pemilihan akun tidak menggantikan validasi tim Pokja, HPS terhadap pagu, dokumen, atau kuorum server.

## Resep UI lanjutan

Setiap key JSON adalah ID tahap dari `--list`. Wajib memiliki `entry` (URL relatif pada host Tender yang dikonfigurasi), `identity` (selector nama paket), `before` (assertion prasyarat), `actions`, `after` (assertion setelah reload). Selector harus berasal dari inspeksi Tender pada host target, bukan endpoint Non-Tender. Semua selector harus cocok tepat satu elemen. Placeholder: `{packageId}`, `{packageName}`, `{tenderId}`. ID tender harus direkonsiliasi dari server bila berbeda dengan ID paket PPK.

Aksi tersedia: `click`, `fill`, `select` (label exact), `check`, `upload`. Assertion: `text`, `visible`, `enabled`, `disabled`. Assertion before/after tidak boleh melakukan mutasi. Pada target Cirebon, live UI menampilkan tombol `Unggah Penawaran` menuju route berjudul “Apendo” dengan branding SPSE V5 [Latihan]. Karena preset harus mengikuti SPSE v6 tanpa APENDO, runner berhenti sebelum route tersebut sampai URL/UI v6 terkonfirmasi. TTE e-Kontrak tetap dilakukan penandatangan QA berwenang melalui mekanisme resmi.

Pemetaan yang masih harus diselesaikan:

1. KUPPBJ selesai: Lengkap, Cirebon Pokja Trial, nota dinas, pemberitahuan dan simpan terverifikasi pada sesi baru.
2. Pokja: BA reviu, parameter, KBLI/legalitas/teknis, Dokmil, seluruh jadwal Tender, persetujuan ketiga anggota dan kuorum sebelum publish.
3. Penyedia/Pokja: pertanyaan; pemasukan penawaran langsung SPSE v6 masih menunggu route/UI v6; BPP, pembukaan penawaran, evaluasi SIKaP dan pembuktian.
4. BAHP/pemenang, sanggah, SPPBJ, kontrak dan bukti tanda tangan seluruh pihak.

### Adapter preparation Tender

Tahap `preparation` memakai adapter UI Tender native. Adapter memeriksa tiga dokumen PPK, mengisi parameter dan checklist, menyimpan seluruh 12 baris jadwal, mengisi klasifikasi dan persyaratan kualifikasi, lalu mengirim undangan serta mengunggah BA reviu. Verifikasi klasifikasi mencocokkan kode dan ID metadata tersembunyi dari server, dan memastikan syarat kualifikasi yang dikonfigurasi tetap terpilih setelah reload. Tahap `approval1`–`approval3` mencatat persetujuan Pakta Integritas dari tiga akun Pokja. `announcement` hanya memublikasikan setelah server membuka aksinya; bila server menahan pengumuman, diagnostik menyertakan isi halaman dan kontrol tanpa mengirim perubahan.

Fixture default sengaja membiarkan jadwal, kualifikasi, undangan, dan BA reviu kosong. Isi nilai tersebut di bagian `preparation`/`documents.reviewMinutes` pada `spse/fixtures/data/tender-workflow.data.js`, atau gunakan override JSON di `.env`. Runner menolak menjalankan browser ketika field wajib belum tersedia dan tidak menganggap tahap selesai.

Manifest tidak menyimpan password. `inFlight` disimpan sebelum mutasi. Jika tahap gagal, jangan menghapus penanda atau mengulang mutasi tanpa memeriksa hasil server; rekonsiliasi ID/status dan bukti terlebih dahulu. Gunakan manifest baru hanya untuk paket baru yang memang ingin dibuat.

Satker persona login (`workUnit`) tetap DINAS PERHUBUNGAN. Filter SiRUP menggunakan `rupWorkUnit` DINAS LINGKUNGAN HIDUP. Nama file manifest tetap dipertahankan untuk kesinambungan checkpoint, meski memuat kata dishub.

### Verifikasi host KUPPBJ — 6 September 2026

Login awal stg-2 dilanjutkan aktivasi sesi KUPPBJ pada pengadaan.eproc.dev sesuai arahan pengguna. Login Vanya Nasyidah berhasil; paket 01M1SBJAW19V955H30R71SVXAD/edit memberi HTTP 200, nama paket QA dan RUP 66962973 sesuai. HTTP 502 sebelumnya teramati pada stg-2; akar masalah server belum diketahui. Runner kini mempertahankan host paket untuk tahap lanjutan setelah login awal. Inspeksi tidak menandai assignment selesai: checkpoint tetap PPK selesai, assignment berikutnya. Bukti: outputs/tender-assignment-pengadaan. Automation dua jam diperbarui untuk memakai pengadaan. Lint menemukan tiga no-conditional-expect pada assertion PPK yang sudah ada; perubahan host tidak menambah error tersebut.

### Approval KUPPBJ selesai — 6 September 2026

Vanya menyetujui dokumen sebagai Lengkap (POST allowinvitepokja HTTP 200), memilih Cirebon Pokja Trial, mengunggah nota dinas QA datatest.pdf, mengirim pemberitahuan, lalu Simpan. Server menampilkan Data Paket berhasil tersimpan. Verifikasi sesi baru pada 07:39 WIB memastikan nama paket, tim, PDF, dan Sudah dikirim tetap tersimpan; peringatan paket belum disampaikan sudah hilang. Kode Tender: 01M1SBJAY5H28SFE1NPDG9CD6N. Checkpoint completed=[ppk, assignment], nextStage=preparation. Bukti: outputs/tender-approval/verified.json di root repo.

Adapter assignment.page.js kini terhubung ke runner, tanpa recipe eksternal untuk KUPPBJ. Nota dinas dapat diatur melalui SPSE_TENDER_ASSIGNMENT_DOCUMENT atau fixture documents.assignment. Sesuai arahan terbaru, login KUPPBJ langsung pengadaan.eproc.dev; halaman /spse/home kosong diarahkan ke daftar paket dan role tetap diverifikasi. Belum memverifikasi akses akun Pokja maupun tahap persiapan Pokja. Sepuluh unit test lulus; lint adapter assignment lulus.

### Akses Pokja terverifikasi — 6 September 2026

Zelaya Susanti berhasil login awal stg-2 lalu mengaktifkan sesi pengadaan. Pilih kepanitiaan Cirebon Pokja Trial, tunggu navigasi selesai, cari nama paket exact lalu tekan Enter. Endpoint /spse/dt/paketpanitia mengembalikan packageId dan tenderId manifest dengan status Draft. Tautan resmi Buat Tender adalah /spse/lelang/01M1SBJAY5H28SFE1NPDG9CD6N/edit; form berhasil dibuka dan menampilkan ketiga anggota yang benar. HTTP 403 pada /spse/paket/{packageId}/edit berasal dari penggunaan route PPK/KUPPBJ untuk role Pokja, bukan bukti penugasan gagal.

Form masih belum lengkap: jadwal belum ada, masa berlaku 0 hari, kualifikasi usaha perlu dipilih, persyaratan dan dokumen penawaran serta BA reviu perlu diisi. Metode default sudah Pekerjaan Konstruksi — Tender — Pascakualifikasi Satu File — Harga Terendah Sistem Gugur. Checkpoint preparation belum ditandai selesai. Bukti akses: outputs/tender-pokja/access-verified.json di root repo. Diagnostik SPSE_TENDER_INSPECT_POKJA_PACKAGE=true membuka form melalui daftar resmi.

### Gangguan login saat kelanjutan persiapan — 6 September 2026

Percobaan navigasi login Pokja timeout 60 detik pada stg-2. Fallback pengadaan.eproc.dev/spse/login juga timeout 60 detik. Ini adalah kegagalan navigasi dari lingkungan automation; penyebab jaringan/server belum dipastikan. Tidak ada mutasi paket atau penanda inFlight baru. Checkpoint tetap preparation; retryAt disimpan dua jam setelah percobaan. session.js kini mencoba fallback hanya untuk timeout navigasi awal stg-2, bukan penolakan kredensial. Diagnostik form persiapan telah ditambah untuk jadwal/LDK/checklist/masa berlaku, tetapi pemetaan baru belum berhasil dijalankan akibat gangguan akses. Sepuluh unit test lulus, lint tanpa error (satu warning force native select).

### Pemeriksaan 7 September 2026

Host pengadaan kembali merespons HTTP 302 menuju autentikasi. Login Pokja mencapai daftar paket pada kedua host, tetapi diagnostik berhenti pada batas waktu total sebelum form persiapan berhasil dibuka. Tidak ada mutasi paket. Diagnostik diperbaiki agar tidak menunggu navigasi jika tim sudah terpilih dan semua wait memiliki timeout terbatas; perubahan ini belum diuji live ulang.

### Persiapan dasar tersimpan — 7 September 2026

Kualifikasi usaha Kecil dan masa berlaku penawaran 60 hari berhasil disimpan dari fixture dan diverifikasi setelah reload pada 10:50 WIB. Manifest menyimpan preparationBasics; completed tetap [ppk, assignment] karena jadwal, persyaratan, Dokmil dan BA reviu belum selesai. Helper preparation-basics.page.js dan scripts/run-tender-preparation-basics.mjs memakai lock, pemeriksaan READY, identitas paket, inFlight sebelum mutasi, dan verifikasi setelah reload. Jangan menghapus inFlight pada kegagalan tanpa rekonsiliasi. Diagnostik subform jadwal/LDK/masa berlaku/checklist berhasil; bukti JSON di packages/web-automation/outputs/tender-preparation-detail.

### Perbaikan timing login Pokja — 7 September 2026

Inspeksi awal gagal karena completeCredentials memakai isVisible yang tidak menunggu form email selesai dimuat; alur melompat ke pemilihan role sementara masih pada identifier. Diganti waitFor visible dengan timeout 30 detik. Retest live lulus hingga form Tender dan subform jadwal, LDK, masa berlaku, checklist; lint tanpa error. Tidak ada mutasi paket dalam run ini. Persiapan tetap belum lengkap.

### Checklist dokumen penawaran tersimpan — 7 September 2026

Tujuh pilihan checklist QA dari fixture selection.offerRequirementIds berhasil disimpan pada form checklist Tender dan diverifikasi checked setelah halaman dibuka ulang. Bukti preparationOfferChecklist pada manifest, verifiedAt 2026-09-07T09:49:38.647Z. Helper konfigurasi dasar kini juga mengisi checklist tanpa menghapus pilihan lain yang sudah ada. Tidak menandai preparation selesai; jadwal, LDK, Dokmil dan BA reviu masih perlu dituntaskan. Lint helper dan runner lulus.

### Pemetaan LDK dari bukti UI

Form /spse/dokumen/{tenderId}/ldk menyediakan NIB, sumber klasifikasi KBLI 2020/SBU 2020/Lainnya, klasifikasi multi-select, syarat administrasi dan teknis. Sebelum implementasi submit, inspeksi pilihan klasifikasi dinamis dan cocokkan skenario konstruksi serta data penyedia; jangan mengisi klasifikasi sembarang hanya untuk melewati validasi. Belum ada perubahan LDK di server.

### Verifikasi dokumen persiapan — 8 September 2026

Inspeksi live login Zelaya melalui stg-2 lalu pengadaan berhasil. Paket exact masih Draft pada Cirebon Pokja Trial. Diagnostik kini juga membaca tautan KAK/spesifikasi (`spek`), rancangan kontrak (`docsskk`), uraian singkat (`uploaduraian`) dan informasi lainnya (`lainnya`). Tiga bagian wajib pertama memberi HTTP 200 dan masing-masing menampilkan datatest.pdf bertanggal 6 September 2026 00:59; tidak perlu mengunggah ulang dokumen QA tersebut. Ini membuktikan keberadaan berkas pada UI, bukan kesesuaian isi dokumen untuk pengadaan nyata. Informasi lainnya opsional dan masih kosong. Bukti terstruktur: outputs/tender-preparation-detail/**/detail-4.json sampai detail-7.json. Tidak ada mutasi paket pada pemeriksaan ini.

Runner --status tetap READY preparation; --resume berhenti karena adapter preparation belum lengkap. Jadwal, LDK dan BA reviu tetap belum selesai, sehingga tidak ada approval Pokja atau pengumuman. Sepuluh unit test Tender lulus; lint diagnostik tanpa error (satu warning force select yang sudah ada).

### Testing headed

Dari root repo: `npm run test:tender:headed --workspace=@automation/web -- --resume`. Opsi `--headed` juga bisa ditambahkan pada runner biasa. Gunakan `SLOW_MO=300` di depan perintah untuk memperlambat aksi. Checkpoint tetap berlaku: preparation yang belum lengkap menghentikan runner sebelum browser dibuka.

Untuk melihat login Pokja dan paket checkpoint tanpa mutasi: `npm run test:tender:inspect:headed --workspace=@automation/web`. Browser ditutup setelah test selesai. Helper `scripts/run-tender-preparation-basics.mjs` juga menerima `--headed`, tetapi helper itu menyimpan konfigurasi dasar dan checklist.

### Inspeksi malam 8 September 2026

Inspeksi read-only kembali berhenti karena context browser tidak tersedia saat cleanup. Tidak ada bukti baru atau mutasi paket. Cleanup diagnostik diperbaiki agar kegagalan penutupan context tidak menutupi error login/navigasi awal; lint tanpa error. Penyebab browser tertutup belum dipastikan. Checkpoint Tender tetap preparation; perubahan jam sesi Non Tender tidak diterapkan ke Tender.

### Inspeksi pulih — 9 September 2026

Login Pokja, pencarian paket exact dan seluruh delapan subform kembali lulus. BA reviu pada form utama berisi list-group kosong tanpa tautan atau tombol upload. Subform LDK yang dibuka langsung sebagai halaman menampilkan select klasifikasi kosong bahkan setelah memilih SBU; hasil ini belum membuktikan endpoint SBU bermasalah, karena subform mungkin membutuhkan inisialisasi JavaScript dari modal halaman utama. Inspeksi berikutnya harus membuka LDK melalui tautan pada form utama sebelum mencari klasifikasi. Bukti: outputs/tender-inspect/**/tender-ui.json dan ldk-sbu-options.json. Tidak ada perubahan paket; preparation tetap belum selesai.

### Inspeksi headed berhasil — 14 September 2026

Inspeksi read-only melalui sesi `QA_Reza` pada host paket `pengadaan.eproc.dev` lulus. Paket exact tetap Draft, identitas Tender dan tim Cirebon Pokja Trial cocok dengan manifest, dan tiga anggota Zelaya Susanti, Agus Iswahyudi, serta Najwa Yuliarti masih belum memberi persetujuan. Jadwal tetap memiliki 12 baris kosong; halaman LDK mengembalikan form `/ldksubmitbaru` dengan sumber KBLI/SBU/Lainnya dan pilihan klasifikasi dinamis; checklist menunjukkan ID fixture 336, 337, 340, 341, 342, 343–346, 347–348. Dokumen KAK, rancangan kontrak, dan uraian singkat tetap menampilkan `datatest.pdf`. Tidak ada mutasi. Bukti terbaru tersimpan di `outputs/tender-inspect/tender-session-inspect-Ins-7c316-2-pokja1-tanpa-mutasi-paket/`.

### Perbaikan diagnostik pemilihan tim — 17 September 2026

Inspeksi headed berikutnya berhasil login sampai host paket, tetapi daftar paket
`/spse/dt/paketpanitia` mengembalikan array kosong dan perubahan `panitiaId` tidak
memicu navigasi penuh. Diagnostik sebelumnya menunggu response navigasi secara
ketat selama 30 detik sehingga berhenti sebelum pencarian paket. Penantian kini
menerima navigasi atau refresh XHR dan tetap mencatat tim terpilih; ini hanya
memperbaiki observability read-only dan tidak mengubah paket. Retest headless
terbatas oleh izin proses Chromium pada lingkungan eksekusi, sehingga bukti live
terbaru tetap run headed yang gagal pada event navigasi lama. Lint diagnostik dan
17 unit test Tender lulus setelah perubahan.
