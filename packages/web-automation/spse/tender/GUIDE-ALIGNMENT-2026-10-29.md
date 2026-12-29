# Kesesuaian automation dengan panduan SPSE desain baru

Tanggal analisis: 29 Oktober 2026.

Sumber: `/Users/rezaa_ym/Downloads/User Guide SPSE - Tender Seleksi (Desain Baru).pdf`, 131 halaman. Nomor halaman di bawah adalah urutan halaman PDF, termasuk sampul. Teks seluruh halaman diperiksa; screenshot pada tahap bersama, Pascakualifikasi 1 File, TTE, dan batas antar skenario diperiksa secara visual.

Kesimpulan: kerangka automation sejalan dengan alur umum Tender Pascakualifikasi 1 File, tetapi belum sesuai sepenuhnya pada detail interaksi dan bukti selesai. Panduan baru mengungkap ketidaksesuaian pada handler Privy dan cara kembali ke SPSE, selain kekurangan pada pembukaan, berita acara, dan penetapan/pengumuman pemenang.

Analisis ini membandingkan dokumen dan source code. Tidak menjalankan transaksi QA atau mengubah manifest maupun kode automation.

## 1. Batas skenario

| Bagian panduan | Halaman | Hubungan dengan target saat ini |
| --- | --- | --- |
| PPK membuat paket, rincian HPS/KBKI, DPP, delegasi Kepala UKPBJ dan Pokja | 4-20 | Tahap bersama yang sudah ada dalam automation UI baru. |
| Pengadaan Barang, Pascakualifikasi 1 File, Badan Usaha, Harga Terendah Sistem Gugur | 20-54 | Acuan utama untuk mekanisme 1 File. |
| Konstruksi, Prakualifikasi 2 Tahap, Badan Usaha | 55-88, sebelum judul bagian berikutnya | Skenario berbeda: ada shortlist, sanggah prakualifikasi, penawaran administrasi/teknis, lalu penawaran harga terpisah. |
| Jasa Konsultansi Badan Usaha Non Konstruksi, Prakualifikasi 2 File, Kualitas dan Biaya | 88-131 | Skenario berbeda: pembukaan dua file, skor/bobot, serta klarifikasi dan negosiasi. |

Preset `cirebon-dishub` memakai Pekerjaan Konstruksi + Pascakualifikasi + Satu File + Harga Terendah Sistem Gugur. Metodenya sejalan dengan bagian 1 File, tetapi jenis pengadaan dan persyaratan konstruksinya bukan contoh Pengadaan Barang dalam panduan. Screenshot konstruksi pada halaman 55 juga menampilkan opsi Pascakualifikasi Satu File; panduan tidak menjabarkan walkthrough konstruksi 1 File secara khusus.

Target semula tetap dapat dipertahankan sebagai konstruksi 1 File dengan pemetaan variasi persyaratan. Jika hendak mereproduksi contoh dokumen persis, gunakan skenario Barang 1 File terpisah dengan RUP, klasifikasi, dokumen, dan data penyedia yang sesuai; jangan mengganti jenis paket QA yang sudah berjalan.

Preset `cirebon-2tahap` belum membuktikan dukungan flow 2 Tahap: factory mengubah metode kualifikasi dan dokumen, tetapi runner tetap memakai daftar 22 checkpoint yang sama, jadwal 12 baris, dan tipe penawaran gabungan `TECHNICAL_ADMINISTRATION_PRICE`. Metode evaluasinya juga masih diwarisi sebagai Sistem Gugur, sementara screenshot halaman 55 memilih Ambang Batas. Dukungan 2 Tahap memerlukan workflow tersendiri.

## 2. Pemetaan langkah dan kekurangan

| Langkah panduan | Halaman | Kondisi source saat diperiksa | Penyesuaian yang diperlukan |
| --- | --- | --- | --- |
| PPK: pilih RUP, lengkapi paket, HPS/KBKI, DPP dan jenis kontrak | 7-15 | Adapter PPK UI baru tersedia; sesuai secara struktur. | Pertahankan verifikasi identitas paket dan dokumen setelah simpan. Rincian persyaratan mengikuti jenis pengadaan. |
| Kepala UKPBJ: kelengkapan DPP, pilih tim Pokja, nota dinas dan pemberitahuan | 16-20 | Adapter delegasi UI baru tersedia. | Cocokkan status dokumen dan status pemberitahuan dengan paket yang tepat. |
| Pokja: metode, jadwal, legalitas/NIB/klasifikasi, KBKI teknis, masa berlaku dan dokumen pemilihan | 20-29 | Tahap preparation tersedia, dengan fixture konstruksi. | Pisahkan konfigurasi Barang dan Konstruksi; jangan menyalin ID checklist konstruksi ke Barang. |
| Undangan reviu dan BA reviu | 30-31 | Fixture/validasi saat ini mewajibkan undangan dan BA reviu. | Panduan menyebut kondisi "apabila dilakukan" dan "jika dibutuhkan". Jadikan cabang eksplisit; preset Cirebon boleh tetap memilih melakukan reviu. |
| Persetujuan pembuatan Tender | 31-33 | Tiga akun Pokja disetujui sebelum pengumuman; pengecekan saat ini menuntut seluruhnya. | Panduan menyebut minimal 50% + 1. Menyetujui 3/3 valid sebagai skenario utama, tetapi belum menguji ambang kuorum atau penolakan. |
| Penyedia ikut Tender dan kirim data kualifikasi | 33-37 | Pendaftaran dan tiga tahap pengiriman kualifikasi tersedia. | Pastikan seluruh data persyaratan terpilih sesuai fixture; setiap penyedia harus terverifikasi sendiri. |
| Prasyarat unggah/TTE | 37, 44 | Jadwal dan pengiriman kualifikasi sudah ditangani; pemeriksaan kesiapan akun Privy belum lengkap. | Tambahkan pemeriksaan kesiapan/kewenangan penandatangan dan petunjuk pengecekan Signature Balance bila tidak tersedia otomatis. Jangan menyimpulkan saldo sebagai penyebab error tanpa bukti. |
| Administrasi/teknis dan masa berlaku penawaran penyedia | 38-39 | Kode menunggu teks Masa Berlaku Penawaran dan mengunggah berkas; belum mengisi atau memvalidasi nilai hari secara eksplisit. | Isi atau konfirmasi nilai minimal sesuai persyaratan Pokja sebelum melanjutkan. |
| Excel harga, PDN, dokumen tambahan | 39-41 | Unduh/isi/upload template, PDN satu baris dan tambahan berkas sudah ada. | Verifikasi total harga aktual sesuai fixture, baris template tetap, serta nilai PDN/pajak yang dipakai. |
| Enkripsi dan unggah | 41-43 | Menunggu Unggah Berhasil, lalu pernyataan bebas virus. | Tambahkan penanganan terbatas untuk status gagal unggah bukti dan tombol Coba lagi; jangan mengulang seluruh submission secara membuta. |
| Ajukan Penawaran dan konfirmasi TTE | 43-44 | Tombol Ajukan, konfirmasi dan inisiasi TTE sudah ditangani, termasuk error GraphQL. | Tetap hentikan pada GenericError; catat request ID untuk penelusuran layanan. |
| Tab Privy sampai verifikasi berhasil | 44-47 | Handler mengenali Sign Document/Sign dan input OTP, tetapi tidak menangani Yes, continue maupun Continue serta tidak menunggu konfirmasi sukses. | Ubah menjadi urutan status yang eksplisit, dengan pemeriksaan halaman setelah setiap tindakan. |
| Kembali ke SPSE, refresh dan lihat penawaran bertanda tangan | 47-49 | Runner menuntut Dokumen Terkirim pada Apendo sebelum kembali. Belum memeriksa surat bertanda tangan lewat Lihat Penawaran. | Ikuti langkah kembali ke SPSE dan verifikasi status akhir di detail paket/server; lihat temuan kritis di bawah. |
| Dekripsi, Selesai Pindai, daftar dokumen dan validitas | 49-51 | Tombol dekripsi, respons pembukaan, dan akses evaluasi diperiksa. | Tambahkan pemeriksaan selesai pindai per penyedia, dokumen terbuka/unduh, serta status dokumen tidak valid. Respons berisi item saja belum cukup. |
| Evaluasi administrasi, kualifikasi, teknis, harga | 51-53 | Empat bagian dievaluasi dan dibaca ulang melalui helper yang meluluskan seluruh persyaratan. | Cocok untuk fixture QA yang seluruhnya memenuhi. Tambahkan skenario gagal, alasan minimal 10 karakter, harga terkoreksi dan kewajaran harga menurut data uji. |
| Buat Berita Acara Hasil Evaluasi | 53 | Belum ada aksi eksplisit dalam adapter evaluasi/winner. | Buat/simpan berita acara pada tahap tersendiri dengan bukti dokumen setelah reload. Jangan menyamakan otomatis nama dokumen ini dengan BAHP tanpa memeriksa UI. |
| Urutan pemenang, persetujuan kolegial, pengumuman | 53-54 | Adapter winner mencoba opsi/radio pertama, lalu memajukan jam. Tidak menjalankan persetujuan pemenang per akun atau pengiriman pengumuman. | Simpan peringkat yang diharapkan dari fixture evaluasi, jalankan persetujuan pemenang, umumkan dan verifikasi hasil/notifikasi. |
| Pembuktian dan masa sanggah untuk 1 File | Tab pembuktian terlihat pada 52-53; penjelasan rinci ada pada skenario lain | Kedua tahap ada di runner; sanggah saat ini hanya cabang tanpa sanggahan. | Bab 1 File belum merinci seluruh langkahnya. Pertahankan kebutuhan target semula dan validasi urutan/UI untuk skenario ini; jangan menghapusnya atau menyalin otomatis alur prakualifikasi. |
| SPPBJ dan penandatanganan kontrak | Tidak ada bab operasional | Adapter masih parsial dan belum menyelesaikan penerbitan maupun tanda tangan final. | Tetap menjadi scope pengguna. Perlu panduan/screenshot tambahan atau inspeksi UI aktual setelah pemenang dan masa sanggah selesai. |

## 3. Temuan kritis TTE

### Konfirmasi Privy belum lengkap

Urutan yang terlihat pada panduan:

1. Setuju & Lanjut Tanda Tangan pada Apendo.
2. Tab Privy: Sign Document.
3. Preview surat: Sign.
4. Confirmation: Yes, continue.
5. Isi OTP yang dikirim ke penandatangan, lalu Continue.
6. Successful Signature Confirmation.
7. Kembali ke tab Apendo, lalu Kembali ke SPSE.
8. Refresh sampai detail paket menyatakan Sudah Dikirim, kemudian buka Lihat Penawaran.

`handleTenderSigningPopup` saat ini menjalankan satu pemeriksaan aksi per frame per pemanggilan. Matcher tombol tidak memuat `Yes, continue` atau `Continue`, dan tidak memverifikasi layar sukses. Walaupun dipanggil berulang, proses dapat berhenti pada dua konfirmasi tersebut.

### Syarat selesai menunggu di halaman yang keliru

Screenshot halaman 48 memperlihatkan halaman Apendo bertuliskan **Dokumen Siap Ditandatangani** dengan tombol **Kembali ke SPSE**. Instruksi sesudahnya meminta status **Sudah Dikirim** diverifikasi pada detail paket setelah sistem menerima hasil dari Privy.

Saat ini `offer.page.js` menunggu heading **Dokumen Terkirim** di Apendo dan melempar error apabila heading itu tidak muncul, sebelum menjalankan navigasi kembali ke SPSE. Panduan tidak mensyaratkan heading tersebut. Ini berpotensi menghasilkan kegagalan palsu setelah tanda tangan berhasil.

Perbaikannya harus memindahkan verifikasi akhir ke detail paket dan status submission server, dengan polling terbatas karena hasil Privy diterima secara asinkron. **Dokumen Siap Ditandatangani tetap tidak boleh dianggap bukti penawaran selesai.** Syarat `SUBMITTED` dan ID submission yang benar harus dipertahankan.

### Hubungan dengan error layanan sebelumnya

Temuan di atas membuktikan adanya ketidaksesuaian pada kode automation, tetapi tidak menjelaskan exception layanan secara pasti. Respons `InternalServerError` pada inisiasi TTE dari percobaan sebelumnya terjadi sebelum URL/tab penandatanganan berhasil diperoleh. Perbaikan handler Privy tidak otomatis memperbaiki exception tersebut. Pemeriksaan kewenangan akun, Signature Balance, dan log request backend menjadi jalur diagnosis berdasarkan bukti baru, tanpa menganggap salah satunya pasti penyebab.

## 4. Alur target yang direvisi

Untuk target awal Pascakualifikasi 1 File hingga kontrak:

1. PPK membuat paket dan DPP; Kepala UKPBJ mereviu dan menugaskan Pokja.
2. Pokja mengatur metode, jadwal, persyaratan, masa berlaku, dan dokumen pemilihan. Reviu bersama PPK dipilih sebagai cabang fixture.
3. Persetujuan pembuatan Tender, pengumuman, dan pendaftaran penyedia.
4. Penjelasan sesuai jadwal dan data kualifikasi penyedia. Cabang pertanyaan/jawaban perlu skenario tersendiri; runner sekarang hanya forum tanpa pertanyaan.
5. Setiap penyedia: masa berlaku, dokumen administrasi/teknis, Excel harga/PDN, enkripsi, surat penawaran, seluruh langkah Privy, lalu status final di SPSE.
6. Pokja membuka penawaran, menunggu pindai selesai, memeriksa dokumen dan validitasnya.
7. Evaluasi empat aspek, pembuktian sesuai alur 1 File yang dikonfirmasi, dan pembuatan berita acara yang diperlukan.
8. Penetapan peringkat pemenang -> persetujuan pemenang oleh anggota Pokja -> pengiriman pengumuman -> verifikasi hasil pada penyedia/publik.
9. Masa sanggah: cabang tanpa sanggahan, ditolak, atau diterima dengan evaluasi/penetapan ulang. Scope cabang disesuaikan skenario uji.
10. PPK menerbitkan SPPBJ -> kontrak -> proses tanda tangan -> status final kontrak. Detail operasional dua tahap terakhir masih membutuhkan acuan UI.

`approval1/2/3` saat ini adalah persetujuan pembuatan Tender. Ketiganya tidak menggantikan persetujuan pemenang pada langkah 8. Sebaiknya langkah berita acara, penetapan, persetujuan pemenang per aktor, dan pengumuman dipisahkan menjadi checkpoint agar resume dan audit tidak hanya bergantung pada satu tahap `winner`.

## 5. Urutan implementasi yang disarankan

| Prioritas | Perubahan | Bukti penerimaan |
| --- | --- | --- |
| 1 | Lengkapi handler Privy dan ubah verifikasi kembali ke SPSE; diagnosis error layanan tetap berjalan terpisah. | Urutan Sign Document -> Sign -> Yes, continue -> OTP -> Continue -> sukses terlewati; dokumen terkirim final di detail paket dan `SUBMITTED` pada server. Kondisi pending/error tidak meloloskan tahap. |
| 2 | Validasi masa berlaku penyedia, harga/PDN dan penanganan status upload/pindai. | Nilai sesuai fixture, seluruh penyedia/dokumen yang diharapkan terbuka dan valid. |
| 3 | Pisahkan berita acara, peringkat, persetujuan pemenang dan pengumuman. | Berita acara tersimpan; pemenang sesuai hasil fixture; persetujuan pemenang tiap aktor tercatat; pengumuman benar-benar dikirim. |
| 4 | Konfirmasi pembuktian/sanggah 1 File dan lengkapi SPPBJ/kontrak. | Status masing-masing tahap dibaca ulang; nomor SPPBJ dan kontrak benar; kontrak ditandatangani hingga final. |
| 5 | Pisahkan workflow Barang 1 File, Konstruksi 1 File, Konstruksi 2 Tahap dan Seleksi 2 File. | Jadwal, metode evaluasi, urutan prakualifikasi, tipe dokumen, serta pembukaan sesuai masing-masing bab. |

Untuk pekerjaan berikutnya, prioritas 1-4 melanjutkan tujuan pengguna yang sudah ada. Prioritas 5 adalah perluasan cakupan bila seluruh varian dalam panduan ingin diautomasi.

## 6. Source yang dibandingkan

- [Urutan workflow dan aktor](workflow.js:7).
- [Factory skenario dan variasi metode](../fixtures/data/tender-workflow.data.js:128).
- [Persetujuan pembuatan Tender](approval.page.js:175).
- [Prasyarat reviu dan jadwal](preparation.page.js:94).
- [Unggah dan TTE penawaran](offer.page.js:152).
- [Handler tab Privy](offer-signing.js:58).
- [Pembukaan penawaran](opening.page.js:67).
- [Evaluasi](evaluation.page.js:67) dan [helper evaluasi](../pom/paket/evaluation.page.js:205).
- [Pembuktian](qualification.page.js:67), [pemenang](winner.page.js:66), dan [sanggah](objection.page.js:72).
- [SPPBJ](sppbj.page.js:66), [kontrak](contract.page.js:67), dan [syarat completed](completion.js:14).

Kesesuaian screenshot membantu memetakan tahapan dan label. Selector DOM, hak akses per aktor, respons server, dan keberhasilan E2E tetap memerlukan validasi pada environment target.
