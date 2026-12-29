# Panduan membaca dan mengubah kode

## Ikuti satu skenario dahulu

Gunakan Flow 4 sebagai contoh yang lebih kecil sebelum membaca alur persiapan
atau evaluasi yang panjang:

1. [Spec Penyedia menerima paket](packages/web-automation/spse/tests/e2e/accept-non-tender-provider.spec.js)
   menunjukkan urutan login, pemilihan paket, dan hasil yang diperiksa.
2. [Workflow fixture](packages/web-automation/spse/fixtures/workflow.fixture.js)
   menyediakan manifest, aktor, dan data skenario. Fixture ini melanjutkan
   [base fixture](packages/web-automation/spse/fixtures/base.fixture.js).
3. [Factory data Flow 4](packages/web-automation/spse/fixtures/data/flow4.data.js)
   membentuk input dari environment dan nilai default.
4. [Page Object Penyedia](packages/web-automation/spse/pom/paket/provider-package.page.js)
   menyimpan locator serta operasi UI. Page Object adalah kelas yang mewakili
   halaman atau bagian aplikasi.
5. [Utilitas manifest](packages/web-automation/spse/utils/package-manifest.js)
   membaca checkpoint dan menyimpan perubahan status beserta bukti.

Untuk mengetahui urutan beberapa skenario, baca daftar `flows` pada
[runner Flow 1–6](packages/web-automation/scripts/run-spse-flow1-6.mjs) atau
daftar `stages` pada [runner jadwal](packages/web-automation/scripts/run-spse-nine-stages.mjs).

## Tanggung jawab setiap folder

| Lokasi di `packages/web-automation/` | Isi |
| --- | --- |
| `scripts/run-*.mjs` | Memilih urutan spec, memeriksa prasyarat, mengunci sesi, dan membaca hasil manifest |
| `scripts/lib/playwright-runner.mjs` | Menjalankan child process Playwright dengan satu worker, tanpa retry, serta meneruskan environment |
| `spse/tests/e2e/` | Menyusun langkah skenario dan memeriksa hasil |
| `spse/tests/diagnostics/` | Inspeksi untuk pengembangan dan penelusuran masalah |
| `spse/fixtures/` | Dependency Playwright: akun, Page Object, manifest, dan data |
| `spse/fixtures/data/` | Factory input bisnis per flow |
| `spse/config/` | Pembacaan dan validasi akun atau konfigurasi runtime |
| `spse/pom/auth/` | Login tiap peran dan pemilihan persona |
| `spse/pom/paket/` | Operasi halaman pada alur paket |
| `spse/pom/new-ui/` | Adapter untuk halaman yang berbeda pada UI baru |
| `spse/pom/training/` | Pemilihan sesi pelatihan dan waktu tahap |
| `spse/utils/` | Aturan manifest, jadwal, upload, dan bukti pengujian |
| `spse/tender/` | Tahapan, Page Object, dan resume khusus Tender |
| `spse/unit/`, `spse/tests/unit/` | Unit test Node; keduanya dibaca oleh `npm run test:spse:unit` |

Konfigurasi deployment dibaca melalui
[`packages/common-module/config/index.js`](packages/common-module/config/index.js).
Profil dan credential lokal tidak disimpan ke Git. Default mode UI adalah legacy;
fixture memilih adapter UI baru ketika `SPSE_UI_MODE=new`.

## Pilih tempat perubahan

- **Data skenario berubah:** ubah factory di `fixtures/data/`. Nilai untuk satu
  run bisa diberikan lewat environment yang dibaca factory tersebut.
- **Tombol atau field berubah:** ubah Page Object yang mewakili halaman itu.
  Untuk perbedaan React/New UI, ikuti [aturan adapter](packages/web-automation/spse/pom/new-ui/README.md).
- **Urutan langkah berubah:** ubah spec atau registry flow/tahap pada runner.
- **Checkpoint atau resume berubah:** periksa utilitas manifest, aturan transisi,
  dan unit test yang berkaitan sebelum mengubah spec.
- **Akun atau endpoint berbeda:** gunakan profil environment; jangan menambahkan
  akun atau URL deployment baru langsung ke spec.

Sebagian nama file lama, seperti `create-health-construction-non-tender.spec.js`,
masih dipakai command yang sudah ada. Baca factory yang dipanggil spec untuk
mengetahui jenis pengadaan aktual. Hindari mengganti nama file tanpa memperbarui
runner, fixture, dan panduan yang merujuknya.

## Manifest dan resume

Manifest adalah file JSON lokal untuk satu paket. File ini menyimpan ID paket,
status, revision, dan evidence hasil tahap sebelumnya. Runner memakai data ini
agar kelanjutan tetap menyasar paket yang sama.

Gunakan fungsi pembaca/penulis manifest yang sudah tersedia. Jangan mengubah
status atau revision dengan menulis JSON sendiri pada alur Non-Tender. Jalur
Tender memiliki checkpoint tersendiri di `spse/tender/workflow.js`.

Nama metode `ensure*` biasanya berarti: periksa hasil yang sudah tersimpan,
lakukan aksi bila diperlukan, lalu baca ulang hasilnya. Pertahankan pemeriksaan
ID paket, aktor, dan hasil server ketika merapikan metode ini.

## Periksa perubahan

Jalankan dari root repository:

```bash
npm run test:spse:unit
npm run lint:spse:check
npm run test:spse -- --list
```

Gunakan `--help`, `--dry-run`, atau `--preflight` untuk memeriksa command runner
sebelum E2E. Pada runner Flow 1–6, `--dry-run` tetap menjalankan preflight sehingga
akun dan konfigurasi yang valid tetap diperlukan.

Setelah perubahan pada locator atau interaksi UI, lakukan E2E pada skenario dan
environment yang sesuai untuk memeriksa perilaku aplikasi. Unit test dan test
discovery hanya memeriksa bagian lokal.

Simpan screenshot, trace, HTML report, dan manifest di folder output/runtime
lokal. Gunakan nama variabel dan pesan error yang menjelaskan peran, tahap,
atau data yang dibutuhkan. Tambahkan komentar untuk alasan sebuah langkah,
terutama urutan upload dan pemulihan sesi yang tidak terlihat dari kode.
