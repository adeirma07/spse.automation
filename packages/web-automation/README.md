# SPSE Web Automation

Seluruh test Playwright di package ini berada di `spse/`.

Mulai dari [README utama](../../README.md) untuk setup dan
[panduan kontribusi](../../CONTRIBUTING.md) untuk hubungan antara runner,
spec, fixture, Page Object, dan manifest.

```text
spse/
├── config/     # validasi environment dan identitas aktor
├── fixtures/   # fixture Playwright dan factory data skenario
├── pom/        # selector serta operasi UI per halaman
├── tests/      # skenario E2E, diagnostics, dan sebagian unit test
├── unit/       # unit test aturan flow, factory, manifest, dan helper
├── tender/     # workflow dan operasi halaman khusus Tender
└── utils/      # state machine manifest dan screenshot panduan
```

Selector UI disimpan di kelas `pom/`; spec hanya mengorkestrasi skenario dan
assertion. Data bisnis dibentuk oleh factory `create*Data`, sedangkan akun dan
manifest masuk melalui `workflow.fixture.js`. Jangan menambahkan credential,
tanggal, atau selector CSS langsung ke spec.

## Struktur yang perlu diubah QA

| Kebutuhan | Lokasi |
| --- | --- |
| Akun, sesi, tanggal, dan nilai sederhana | `.env` di root repository |
| Sesi/tahap otomatis Flow 4 | `spse/fixtures/data/flow4.data.js` |
| Skenario paket Flow 1 | `spse/fixtures/data/non-tender.data.js` |
| Jadwal/persyaratan Flow 3 | `spse/fixtures/data/pokja-approval.data.js` |
| Pertanyaan dan jawaban Flow 5 | `spse/fixtures/data/flow5.data.js` |
| Selection, file, dan nilai penawaran Flow 6 | `spse/fixtures/data/flow6.data.js` |
| Evaluasi dan Pembuktian Kualifikasi Flow 7 | `spse/fixtures/data/flow7.data.js` |
| Harga negosiasi Flow 8 | `spse/fixtures/data/flow8.data.js` |
| Urutan pemenang Flow 9 | `spse/fixtures/data/flow9.data.js` |
| Data SPPBJ Flow 10 | `spse/fixtures/data/flow10.data.js` |
| Draf dan undangan kontrak Flow 11 | `spse/fixtures/data/flow11.data.js` |
| SSKK dan cara pembayaran Flow 12 | `spse/fixtures/data/flow12.data.js` |
| SPP Flow 13 | `spse/fixtures/data/flow13.data.js` |
| Pembayaran Flow 14 | `spse/fixtures/data/flow14.data.js` |
| Status kontrak Flow 15 | `spse/fixtures/data/flow15.data.js` |
| Registry seluruh sembilan tahap jadwal | `spse/utils/procurement-schedule-stages.js` |
| Perubahan locator/behavior halaman | kelas terkait di `spse/pom/` |

Manifest merupakan state machine berversi. Setiap perubahan memakai revision,
lock file, penulisan atomik, dan aturan transisi status. Karena itu Flow 2–6
dapat dilanjutkan dari checkpoint yang sudah tervalidasi tanpa mengulang aksi
yang sudah berhasil. Jangan mengedit `status`, `revision`, atau `history`
manifest secara manual.

Konvensi perubahan:

- Simpan locator dan operasi halaman di POM; spec hanya menyusun alur dan assertion.
- Tambahkan data skenario melalui factory/fixture, bukan object global yang dimutasi.
- Utamakan role, label, dan state server/UI yang stabil; hindari selector persona ID atau `.first()` sebagai fallback lintas akun.
- Tunggu state nyata (response, status, row DataTable, atau nilai tersimpan), bukan jeda waktu tetap untuk proses bisnis.
- Buat aksi resume sebagai `ensure*`/rekonsiliasi: cek hasil server dahulu, lakukan aksi hanya bila hasil belum ada, lalu transisikan manifest.
- Field wajib harus gagal cepat dengan pesan yang menyebut data/selector yang hilang; jangan menelan error upload atau penyimpanan.

## Runner Flow 1–6

Runner resmi menjalankan satu paket secara berurutan dari PPK sampai Penyedia.
Setiap spec dijalankan dengan `--project=spse --workers=1 --retries=0`,
sehingga manifest dan sesi yang sama tidak diproses paralel.
Flow 1 menggunakan skenario canonical Dinas Kesehatan, Pengadaan Barang,
Penunjukan Langsung, pagu di atas Rp10 miliar, dan HPS Rp10 miliar.

Konfigurasikan `.env` di root repository dan akun PPK utama di
`packages/common-module/config/env.sit.json` atau `env.uat.json`. Minimal
sediakan akun PPK, Kepala UKPBJ, Pokja 1–3, serta Penyedia. Pilih Pokja dengan
nama exact atau index 1-based (default `1`). Detail
field fixture berada di
[Panduan operasional](spse/PANDUAN-OPERASIONAL.md#konfigurasi-data-test-flow-16).

Jalankan seluruh flow dari root repository:

```bash
npm run test:spse:flow1-6 -- --preflight --session 30
npm run test:spse:flow1-6 -- --headed --session 30
```

Runner membuat path manifest baru jika Flow 1 dimulai tanpa
`SPSE_OUTPUT_PACKAGE_MANIFEST`, lalu meneruskan path yang sama ke Flow 2–6.
Default organisasi Kepala UKPBJ adalah `KOTA CIREBON`. Flow 4–6 memakai satu
sesi privat dalam rentang 30–39 (default Sesi #30), atau ID kelas yang diberikan
melalui `SPSE_TRAINING_SESSION_ID`/`--session`.
Untuk melanjutkan paket yang sudah ada:

```bash
npm run test:spse:flow1-6 -- \
  --from 3 --to 6 \
  --manifest /absolute/path/package-manifest.json \
  --headed
```

Resume otomatis berdasarkan status manifest:

```bash
npm run test:spse:flow1-6 -- \
  --resume \
  --manifest /absolute/path/package-manifest.json \
  --session 30
```

Runner menolak boundary status yang tidak cocok dan mengunci kombinasi
endpoint/sesi selama Flow 4–6 agar dua proses tidak mengubah sesi yang sama.
Satu eksekusi browser dikumpulkan di `outputs/qa-runs/<run-id>` dengan summary
JSON/Markdown, snapshot manifest, dan report/artifact terpisah per Flow.

Periksa urutan tanpa membuka browser atau mengubah data:

```bash
npm run test:spse:flow1-6 -- --dry-run
npm run test:spse:flow1-6 -- --help
```

Gunakan `npm run lint:spse:check` untuk validasi tanpa mengubah source, dan
`npm run lint:spse:fix` hanya ketika memang ingin menerapkan autofix. Unit test
factory dan manifest dapat dijalankan tanpa akses VPN:

```bash
npm run test:spse:unit
```

Runner sengaja memakai `--retries=0`; pemulihan dilakukan berdasarkan status
manifest dan bukti dari UI, bukan dengan mengulang seluruh flow secara buta.

## Runner sembilan tahap jadwal

Runner ini melanjutkan manifest Flow 4 berstatus `ACCEPTED_BY_PROVIDER`, lalu
menjalankan sembilan tahap jadwal secara serial. Pemetaan automation-nya adalah:

| Tahap | Flow |
| --- | --- |
| 1 Pemberian Penjelasan | Flow 5 |
| 2 Upload Dokumen Penawaran | Flow 6 |
| 3 Evaluasi | gate awal Flow 7 |
| 4 Pembuktian Kualifikasi | Flow 7 |
| 5 Klarifikasi dan Negosiasi | Flow 8 |
| 6 Penetapan Pemenang | Flow 9 |
| 7 Pengumuman Pemenang | gate awal Flow 10 |
| 8 SPPBJ | Flow 10 |
| 9 Penandatanganan Kontrak | Flow 11 |

Minimal, `.env` harus menyediakan `SPSE_POKJA_1_USERNAME/PASSWORD` dan
`SPSE_PROVIDER_USERNAME/PASSWORD`. Tahap 8–9 memakai akun PPK Flow 1 dari
konfigurasi environment; `SPSE_FLOW10_PPK_USERNAME/PASSWORD` dapat diisi untuk
override. Isi juga
`SPSE_FLOW10_PPK_ORGANIZATION` dengan organisasi yang benar. Credential tidak
boleh ditulis langsung di spec atau disimpan ke repository.

Jalankan seluruh tahap dari root repository:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --headed
```

Setiap tahap membaca `/spse/nontender/{procurementPackageId}/jadwal`, lalu
memakai titik tengah rentang tahap. Tahap lanjutan memakai sesi privat 30–39
atau ID kelas dari opsi `--session` (default #30); runner meneruskan sesi yang sama kepada
Flow 7, Flow 8, Flow 9, Flow 10, dan seluruh subflow Flow 11 serta mengunci sesi
tersebut selama eksekusi.
Variabel `*_TIME` hanya merupakan override opsional.
Gunakan `--from-stage`, `--to-stage`, atau
`--dry-run` untuk resume dan inspeksi urutan. Resume melewati Tahap 3/7 ditolak
bila evidence Evaluasi/Pengumuman belum tersedia pada manifest.

Tahap 3–9 memakai lock atomik per base URL dan sesi. Tepat sebelum browser
dijalankan, runner otomatis memeriksa credential Pokja, HTTPS base URL, status
dan identitas manifest, provider exact, serta prerequisite Evaluasi untuk
Tahap 4. Pemeriksaan yang sama dapat dijalankan tanpa browser/mutasi:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --from-stage 3 --to-stage 4 --session 30 --preflight
```

Baseline live 2 September 2026 untuk Flow 7 dinyatakan stabil: Tahap 3 dan 4
lulus pada paket `[072]`, kemudian lulus kembali dalam satu rerun CLI. Tahap 4
memverifikasi undangan server, status VMS `Terverifikasi`, 7/7 checklist
Pembuktian Kualifikasi setelah reload, kolom B `TERBUKTI`, dan status manifest
`FLOW7_QUALIFICATION_PROVEN`.

Untuk paket yang statusnya sudah lebih maju, audit evidence tanpa mengubah
sesi, halaman, atau manifest:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --from-stage 1 \
  --to-stage 8 \
  --verify-only
```

`--verify-only` berbeda dari `--dry-run`: dry run hanya menampilkan urutan
spec, sedangkan verify-only memeriksa bukti persisten setiap tahap. Gunakan
mode ini saat replay live berisiko mengulang upload, evaluasi, penetapan, atau
mengubah sesi paket yang telah maju.

Sebelum report teks/JSON dipublikasikan, jalankan pemeriksaan data sensitif:

```bash
npm run check:spse:artifacts -- /absolute/path/report-folder
```

Raw trace, screenshot, video, dan snapshot state tetap lokal/diabaikan Git.
Matrix canary Flow 7 mencakup baseline, sesi batas #39, rerun tanpa kenaikan
revision, provider mismatch, dan perubahan kontrak DOM.

Flow 9 memakai provider dari manifest dan mewajibkan identitas yang sama sejak
paket diterima, Flow 7, hingga negosiasi Flow 8. Penetapan hanya dapat lulus
bila upload BAHP tersedia, marker terminal pemenang terbaca setelah reload,
dan tepat tiga akun Pokja unik telah menyetujui. Rerun dengan state server yang
sama tidak menaikkan revision manifest; perubahan status memakai compare-and-set.

Flow 10 memvalidasi Pengumuman Pemenang sebelum membuka SPPBJ. Jadwal
Pengumuman harus berada setelah akhir Penetapan Pemenang. Nomor SPPBJ default
dibentuk deterministik dari nomor paket, bulan, dan tahun jadwal; tanggal form
wajib sama dengan tanggal tahap SPPBJ. Seluruh delapan field utama dibaca ulang
dari detail server, dan ID SPPBJ harus cocok antara response/redirect dan daftar
SPPBJ paket yang sama. Update evidence dan transisi status dilindungi revision
compare-and-set serta tidak ditulis ulang pada rerun identik.

Tahap 9 belum selesai hanya karena draf dan undangan kontrak berhasil.
Penyelesaian memerlukan tanda tangan PPK dan Penyedia serta status server
`SIGNED/SELESAI`; status manifest finalnya `FLOW11_CONTRACT_SIGNED`. Bila
kontrol **Tanda Tangan/TTD/Privy** tidak tersedia atau disabled, guard berhenti
tanpa menaikkan status dan runner tidak melaporkan sembilan tahap selesai.

Setup `.env`, urutan langkah per tahap, evidence manifest, resume, screenshot,
dan batasan penandatanganan dijelaskan lengkap di
[Panduan Sembilan Tahap](spse/PANDUAN-SEMBILAN-TAHAP.md).
## Pemetaan Flow

Nomor Flow adalah modul automation. Nomor tahap pada runner jadwal adalah
urutan jadwal pemilihan; keduanya memakai penomoran berbeda.

| Flow kode | Proses | Cara menjalankan |
| --- | --- | --- |
| 1–4 | Pembuatan paket, penugasan UKPBJ/Pokja, penerimaan Penyedia | Runner `test:spse:flow1-6` |
| 5–6 | Penjelasan dan penawaran | Runner Flow 1–6; juga tahap 1–2 pada runner jadwal |
| 7–10 | Evaluasi, pembuktian, negosiasi, pemenang, SPPBJ | Tahap 3–8 pada runner jadwal |
| 11 | Draf, undangan, dan pemeriksaan/tanda tangan kontrak | Tahap 9 pada runner jadwal |
| 12–14 | SSKK/cara pembayaran, SPP, pembayaran | Spec per Flow atau runner e-Kontrak gabungan |
| 15 | Status kontrak | Spec `spse/tests/e2e/flow15-econtract-status.spec.js` |

Flow 12–15 tersedia di kode, tetapi tidak otomatis dijalankan oleh runner sembilan
tahap pada mode biasa. Penyelesaian kontrak dan persetujuan pembayaran Penyedia
juga mempunyai spec khusus profil preproduction/OAP. Baca prasyarat masing-masing
spec sebelum menjalankannya. Ketersediaan kode tidak menyatakan semua tahap telah
lulus di setiap environment; hasil live bertanggal ada di
[STABILITY.md](spse/STABILITY.md) dan [PREPRODUCTION.md](spse/PREPRODUCTION.md).

## Runner e-Kontrak gabungan F11–F14

Untuk menggunakan satu sesi PPK pada draf kontrak, undangan, SSKK, SPP, dan
pembayaran, jalankan dari root repository setelah F10:

```bash
npm run test:econtract:combined --workspace=packages/web-automation -- --headed
```

Set `SPSE_PACKAGE_MANIFEST` ke manifest paket yang sama. Detail urutan, resume,
dan prasyarat: [ECONTRACT-COMBINED.md](spse/ECONTRACT-COMBINED.md).
