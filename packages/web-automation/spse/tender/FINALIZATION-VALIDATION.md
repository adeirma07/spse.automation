# Validasi tahap akhir Tender

**Pembaruan 30 Oktober 2026:** run paket baru `[QA][REZA] Revitalisasi Gapura Batas Kota (Tuparev)`, Tender `01M63ZJDSY18TYKNSKBHDCKC6W`, selesai 22/22 checkpoint hingga e-Kontrak **Selesai**. Rekonsiliasi dari sesi baru mengonfirmasi nomor kontrak, pemenang, nilai Rp1.850.000, ID SPPBJ, dan status final. 312 unit test serta 33 regresi browser lokal lulus. Lihat [laporan final](../../../../output/documents/tender-qa-reza-new-e2e-2026-10-29.md). Bagian 29 Oktober berikut merupakan riwayat validasi paket berbeda.

Pembaruan 29 Oktober 2026. Berlaku untuk paket `[QA][Reza] Revitalisasi Gapura Batas Kota (Tuparev)`, Tender ID `01M6368KPWZXX4W2WCV822JJAS`, pada `https://pengadaan.eproc.dev/spse/`.

## Perubahan

- Penetapan pemenang membaca peserta lulus K/A/T/H dan harga terkoreksi dari tabel server. Bila kolom harga terkoreksi tidak tersedia, adapter memakai kolom harga penawaran yang dikenali. Harga kosong, singkatan yang ambigu, atau harga terendah sama menghentikan pemeringkatan otomatis. Nama/ID peserta tidak lagi ditulis tetap.
- Ketiga persetujuan Pokja dibaca ulang dan dicocokkan dengan roster skenario. Akun Pokja tambahan menggunakan browser context terpisah. Error login/persetujuan diteruskan.
- Publikasi pemenang harus memuat nama exact pada bagian pemenang, serta BAHP yang benar-benar dapat diunduh sebagai dokumen HTTP 200.
- SPPBJ harus muncul pada daftar dengan filter `lelangId` yang sesuai, nomor exact, ID record, dan penyedia yang cocok. Nomor dibaca ulang dari formulir detail. POST berhasil tanpa record tersimpan tetap gagal.
- Kontrak memakai record SPPBJ yang sama. Nomor dan nilai draf diverifikasi sebelum tanda tangan. Status final berasal dari sel status record setelah reload. Draf, tanda tangan tertunda, dan callback yang belum selesai tidak meluluskan checkpoint.
- Jika nilai kontrak tidak dikonfigurasi, nilai yang diharapkan mengikuti harga pemenang terverifikasi. Nilai bawaan Rp1,90 juta pada runner dihapus.
- Bukti versi lama tanpa `verificationVersion` dan `serverVerification` meminta rekonsiliasi. Host, Tender ID, package ID, ID SPPBJ, hasil reload, dan checkpoint sebelumnya ikut diverifikasi.

## Rekonsiliasi paket aktif

`--reconcile` kini mendukung `winner`, `sppbj`, dan `contract`, selain penawaran. Perintah hanya membaca halaman server; tidak menjalankan adapter transaksi atau mengubah jam kelas. Penulisan manifest ditolak jika file berubah selama pemeriksaan.

Rekonsiliasi langsung pada 29 Oktober 2026 pukul 19:50 WIB berhasil membaca `Belum Ada Pemenang` pada detail paket exact. Empat tahap `winner`, `objection`, `sppbj`, dan `contract` dipindahkan ke `invalidatedCheckpoints`, lengkap dengan bukti lamanya. Manifest aktif berisi 18 checkpoint valid, tahap berikutnya `winner`, tanpa `inFlight`. Bukti tiga penawaran `SUBMITTED` dipertahankan.

```sh
npm run test:tender:cirebon --workspace=@automation/web -- --status
npm run test:tender:cirebon --workspace=@automation/web -- --reconcile
npm run test:tender:cirebon --workspace=@automation/web -- --stage winner
```

`--stage` menjalankan transaksi pada tahap yang dipilih. `--reconcile` tidak boleh melewati checkpoint pertama yang belum valid.

## Data formulir

Nomor SPPBJ dapat diberikan melalui `SPSE_TENDER_SPPBJ_NUMBER`; bila kosong, nomor QA stabil diturunkan dari Tender ID. Saat melanjutkan record lama, nomor pada manifest dicari secara exact sebelum membuat record baru.

`SPSE_TENDER_SPPBJ_FIELDS` adalah objek JSON dengan nama field form Tender, misalnya `sppbj.sppbj_lamp`, `sppbj.sppbj_tgl_kirim`, `sppbj.sppbj_kota`, `sppbj.jabatan_ppk_sppbj`, `sppbj.alamat_satker`, `sppbj.jaminan_pelaksanaan`, dan `sppbj.masa_berlaku_jaminan`.

`SPSE_TENDER_CONTRACT_FIELDS` adalah objek JSON dengan nama field form Surat Perjanjian, misalnya `kontrak.kontrak_lingkup_pekerjaan`, `kontrak.kontrak_tanggal`, dan `kontrak.kontrak_kota`. Nomor tetap berasal dari `SPSE_TENDER_CONTRACT_NUMBER`. Field dikonfigurasi sesuai formulir yang tersedia; field yang tidak ditemukan menghentikan pengisian. Adapter tidak melengkapi alamat, rekening, atau jaminan dengan nilai tebakan.

Untuk E-Kontrak pada `pengadaan.eproc.dev`, Surat Perjanjian juga memerlukan lingkup pekerjaan, wakil sah penyedia, jabatan wakil, nomor SK PPK, nama bank, nomor rekening, dan nama pemilik rekening. Nilai untuk field ini harus berasal dari data QA yang sengaja dikonfigurasi; runner berhenti sebelum menyimpan bila field belum diisi. Validasi server setelah POST dibaca dari pesan kesalahan yang tampil, sementara hasil sukses harus tetap dibaca ulang dari server.

## Pengujian dan batas

Hasil akhir: 306 unit test lulus, 16 regresi browser lokal lulus, dan satu rekonsiliasi langsung QA lulus. ESLint pada file perubahan serta pemeriksaan whitespace lulus. Pengujian browser lokal berjalan dengan semua permintaan diarahkan ke fixture, bukan server pengadaan.

Regresi lokal menggunakan halaman browser yang disimulasikan untuk menguji hasil server setelah reload: ketiadaan pemenang, persetujuan belum lengkap, BAHP gagal, nomor/penyedia SPPBJ berbeda, POST gagal, POST 200 tanpa record, draf kontrak, kontrol tanda tangan hilang, nilai kontrak berbeda, dan status yang berubah setelah reload. Hasil lengkap dicatat pada `outputs/tender-finalization-regression`.

```sh
npm run test:unit --workspace=@automation/web
cd packages/web-automation
node ../../node_modules/@playwright/test/cli.js test --config=tender-finalization.config.js
```

Perbaikan validasi telah diuji pada regresi lokal dan rekonsiliasi server. Penetapan/publikasi pemenang, penerbitan SPPBJ, serta tanda tangan kontrak pada paket QA aktif belum dinyatakan selesai. Adapter berhenti bila struktur UI, data formulir, atau proses tanda tangan belum tersedia. Regresi lokal tidak membuktikan integrasi TTE atau seluruh transaksi E2E berhasil.

## Dialog berita acara dan pengumuman (30 Oktober 2026)

`SPSE_TENDER_BERITA_ACARA` menerima array JSON `{kind,number,date,file,info}`. Jenis yang didukung adalah `UPLOAD_BA_EVALUASI_PENAWARAN` dan `UPLOAD_BA_HASIL_LELANG`; tanggal `DD-MM-YYYY`, file PDF absolut, dan nomor wajib diisi. Nama dan tautan dokumen diperiksa kembali setelah reload. Karena UI tidak menampilkan nomor BA yang dikirim, isi PDF hasil unduh dibandingkan SHA-256-nya dengan file QA sumber. Tombol Cetak/Upload tidak dihitung sebagai dokumen tersimpan.

Form BA harus dibuka melalui tombol dialog UI. Pada paket QA, navigasi langsung ke `/spse/berita_acara/{tenderId}/formba` menghasilkan HTTP 500; permintaan AJAX yang dipicu tombol UI menghasilkan HTTP 200. Adapter memakai interaksi UI, menunggu file ID dan path hasil upload sebelum mengirim form, lalu membaca hasil server.

Jika penetapan dan persetujuan ketiga Pokja telah tersimpan tetapi tahap `winner` masih `inFlight`, gunakan `test:tender:cirebon -- --complete-winner` dengan manifest dan konfigurasi dokumen yang sama. Kelanjutan ini mengharuskan peringkat pertama, identitas peserta, dan seluruh persetujuan sudah valid pada server. Ia hanya melengkapi dokumen dan pengumuman; pemeringkatan tidak dijalankan ulang. Penyimpanan checkpoint memakai lock dan perbandingan isi manifest agar hasil proses lain tidak tertimpa.

## e-Kontrak SPSE dan validasi transaksi (30 Oktober 2026)

`SPSE_TENDER_ECONTRACT` menerima objek JSON dengan `paymentMethod` (`Sekaligus`), `sskkDocument`, `fhoDocument`, `proofDocument`, `proofDate` (`YYYY-MM-DD`), `spmk.fields`, dan `payment.fields`. Nama field mengikuti form server yang diinspeksi, dengan tanggal SPSE `DD-MM-YYYY`. Data wajib tidak diisi otomatis dengan nilai tebakan. File PDF memakai path absolut. Penyelesaian otomatis progres/pembayaran dibatasi ke nama paket berawalan `[QA][REZA]` pada `pengadaan.eproc.dev`.

Adapter `ekontrak.page.js` menyimpan serta membaca ulang SSKK/cara pembayaran, SPMK, BAP/BAST, progres fisik 100%, dan FHO. ID kontrak berasal dari form SSKK; URL SPMK dan BAP persisten disimpan dari redirect server. Nomor, nilai, ID SPPBJ, ID kontrak, dan parameter URL harus cocok. PDF SSKK/FHO hasil unduh harus cocok SHA-256 dengan sumber. Bukti parsial dicatat pada `evidence.contractProgress` agar resume tidak membuat ulang dokumen yang telah tersimpan.

Input kalender dipilih melalui widget UI dan dibaca ulang; input uang diverifikasi melalui nilai AutoNumeric. Submit menunggu navigasi POST yang didaftarkan sebelum klik. HTTP 302 yang kembali dengan pesan **Data gagal tersimpan** tetap gagal. Tanggal selesai SPMK harus setelah tanggal SPMK; nilai yang sama ditolak server pada run QA.

Tautan daftar **Kontrak** adalah label aksi. Nomor aktual dibaca dari form Surat Perjanjian setelah reload dan wajib cocok dengan nomor yang diharapkan; label aksi tidak dihitung sebagai nomor kontrak.

Pengajuan pembayaran buyer memerlukan HTTP 200 dari `proposePaymentOutsideSystem`. Jika pengajuan telah diterima dan callback masih tertunda, automation berhenti sebagai pending tanpa mengirim ulang. Persetujuan penyedia menggunakan akun yang cocok tepat dengan pemenang, notifikasi pembayaran untuk Tender/package ID yang sama, halaman `/payment/pos-approval/{contractId}`, total pembayaran yang cocok, dan hasil HTTP 200 `decidePaymentOutsideSystem.isSuccess === true`. Notifikasi penerimaan penawaran tidak dipakai sebagai notifikasi pembayaran.

Kontrak dengan status server **Selesai** hanya diterima melalui mode `SPSE_ECONTRACT` dengan `serverCompleted: true`, `signed: false`, detail kontrak terverifikasi, serta kelima bukti subproses yang cocok dan persisten. Mode TTE terpisah tetap memerlukan bukti tanda tangan. Draf atau boolean sukses tanpa bukti server tidak meluluskan checkpoint. Run ini membuktikan penyelesaian e-Kontrak SPSE dan tidak membuktikan TTE kontrak.

Kelas QA SPSE memakai tanggal simulasi November 2026. Kalender buyer membatasi tanggal bukti hingga tanggal aktual 30 Oktober 2026; run menggunakan tanggal yang diterima UI tersebut. Perbedaan jam dicatat sebagai batas integrasi QA. Dokumen dan bukti pembayaran adalah dummy pengujian. Run selesai melalui resume setelah perbaikan; belum dilakukan pengulangan kedua dari paket kosong.
