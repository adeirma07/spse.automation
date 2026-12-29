# Pengujian kestabilan SPSE

Gunakan UI baru untuk pemilihan RUP, satu worker, dan `retries=0`. Runner memakai checkpoint manifest agar resume tidak membuat paket baru atau mengulang persetujuan yang sudah tervalidasi.

## Perbaikan 14 Oktober 2026

- Pertanyaan: tunggu elemen tersimpan, jangan memakai `isVisible()` sebagai penantian. Sebelum mengirim pertanyaan yang tampak belum ada, refresh baca-saja dan periksa ulang server.
- Error browser selain timeout diteruskan, bukan diperlakukan sebagai data belum ada.
- Counter Flow 5 harus tepat sesuai fixture. Kelebihan pertanyaan/jawaban membuat test gagal; jangan menghapus data atau melonggarkan assertion untuk memaksakan lulus.
- Upload BA Reviu UI baru: diagnosis runtime membuktikan fragment form tidak memuat jQuery (`$ is not defined`). Jangan menunggu atau menyuntikkan dependency secara buta. Gunakan signed upload + validasi status server yang sama dengan Flow 1, isi fileId/path hasil server, lalu submit form asli melalui requestSubmit. Verifikasi identitas tujuan submit dan link BA persisten. Form legacy tetap memakai input UI.
- HPS disimpan sebelum Afirmasi OAP diperiksa. Resume dengan tabel HPS kosong masuk jalur pengisian, bukan menganggap rincian sudah ada.

Refresh baca-saja bukan retry transaksi. Menambah retry test atau waktu tunggu tanpa mengidentifikasi penyebab tidak membuktikan kestabilan.

## Kriteria penerimaan

1. Tiga run paket baru berturut-turut, tanpa resume, test retry, input manual, atau duplikasi.
2. Nilai dan file tetap tersimpan setelah refresh, dan counter tepat sesuai fixture.
3. Identitas paket, perusahaan penyedia, sesi pelatihan, dan jadwal tahap tidak berubah diam-diam.
4. Error aplikasi dipisahkan dari kegagalan automation. Tidak tersedia kontrol tanda tangan berarti tahap akhir terhalang, bukan kontrak SIGNED.
5. Simpan manifest, laporan, dan screenshot. Trace dapat berisi autentikasi; jangan dipublikasikan mentah.

Run 14 Oktober 2026 menggunakan manifest `spse/runtime/packages/armudi-oap-stability-20261014.json`. Percobaan awal berhenti di kesiapan upload Flow 3; setelah perbaikan dilanjutkan pada paket yang sama. Karena ada resume, run tersebut **bukan** bukti lulus sekali jalan. Hasil akhir dicatat terpisah pada laporan QA.

Unit regression: `spse/unit/explanation-idempotence.test.js` dan `spse/unit/pokja-upload-ready.test.js`.

Perbaikan lanjutan 14 Oktober: `spse/unit/signed-upload-prepare.test.js` memastikan tahap persiapan signed upload tidak menyimpan metadata dan menolak scan gagal. Resume Flow 3 pada paket `01M4WM2NA8PG3WQ1QBZHPTE6N4` lulus memakai jalur signed API/native form. Ini belum membuktikan seluruh E2E sekali jalan setelah perbaikan terakhir.

Verifikasi berikutnya: run R2 (`armudi-oap-one-pass-20261014-r2.json`) lulus Flow 1–6 sampai administrasi Flow 11–14 tanpa resume/retry test. Tanda tangan PPK tetap tidak tersedia, sehingga E2E sampai SIGNED belum lulus. Satu run bersih sampai checkpoint tersebut belum memenuhi kriteria tiga run bersih berturut-turut. Laporan: `outputs/qa-runs/armudi-oap-one-pass-20261014-r2-stages/ringkasan.md`.
