# Panduan operasional Flow 1–11

Referensi parameter, resume, dan hasil pengujian historis. Tanggal pada tabel
stabilitas menunjukkan build yang diuji saat itu. Untuk mulai membaca kode,
lihat [README utama](../../../README.md) dan [panduan kontribusi](../../../CONTRIBUTING.md).
Untuk UI baru dan preproduction, gunakan juga [peta modul](../README.md),
[catatan kestabilan](STABILITY.md), serta [panduan preproduction](PREPRODUCTION.md).

Automation end-to-end proses paket **Non-Tender – Penunjukan Langsung** pada SPSE. Flow 1–6 memakai satu manifest yang sama agar paket selalu dapat dilacak saat berpindah dari PPK ke Kepala UKPBJ, Pokja, dan Penyedia.

> Test membuat dan mengubah data SPSE. Gunakan hanya environment dan akun pengujian yang disetujui.

## Alur dan status

| Flow | Aktor | Proses | Status akhir manifest |
| --- | --- | --- | --- |
| 1 | PPK | Membuat paket, HPS, dokumen persiapan, dan mengirim ke UKPBJ | `SENT_TO_UKPBJ` |
| 2 | Kepala UKPBJ | Review, memilih Pokja, upload Nota Dinas, dan mengirim paket | `SENT_TO_POKJA` |
| 3 | 3 anggota Pokja | Melengkapi paket dan menyetujui Pakta Integritas | `POKJA_APPROVED` |
| 4 | Penyedia | Menyetujui Pakta Integritas dan mengikuti paket | `ACCEPTED_BY_PROVIDER` |
| 5 | Penyedia + Pokja | Lima pertanyaan pemberian penjelasan dan lima jawaban | `FLOW5_EXPLANATION_COMPLETED` |
| 6 | Penyedia | Mengirim kualifikasi, Surat Penawaran, teknis, harga, PPN, dan TKDN/PDN | `FLOW6_SUBMISSION_COMPLETED` |
| 7 | Pokja | Evaluasi empat bagian, undangan, konfirmasi VMS, dan checklist Pembuktian Kualifikasi | `FLOW7_QUALIFICATION_PROVEN` |
| 8 | Pokja | Klarifikasi teknis, upload BAHN, dan negosiasi harga | `FLOW8_NEGOTIATION_COMPLETED` |
| 9 | Pokja | Upload BAHP, penetapan pemenang, dan tiga persetujuan Pokja unik | `FLOW9_WINNER_SET` |
| 10 | Pokja + PPK | Pengumuman Pemenang dan penerbitan SPPBJ | `FLOW10_SPPBJ_COMPLETED` |
| 11 | PPK + Penyedia | Draf, undangan, dan penandatanganan kontrak kedua aktor | `FLOW11_CONTRACT_SIGNED` |

### Status stabilitas live terakhir

Status berikut berasal dari canary staging tanggal **2 September 2026** pada
paket numeric `[072]` dan Sesi privat #30. Status ini harus diperbarui setiap
kali ada retest penuh; kelulusan unit test tidak menggantikan bukti E2E.

| Flow | Hasil live | Keterangan |
| --- | --- | --- |
| 1 | **PASS / stabil** | Paket dibuat, HPS Rp10 miliar tersimpan setelah reload, nama numeric berurutan, dan diteruskan kepada Kepala UKPBJ Kota Cirebon. |
| 2 | **PASS / stabil** | Kepala UKPBJ Kota Cirebon membuka package ID exact, memilih `Cirebon Pokja Trial`, mengunggah Nota Dinas, mengirim pemberitahuan, dan menghasilkan `SENT_TO_POKJA`. |
| 3 | **PASS / stabil** | Pencarian server-side menemukan paket exact, konfigurasi dan jadwal tersimpan, lalu tiga akun Pokja unik menyetujui paket sampai `POKJA_APPROVED`. |
| 4 | **PASS / stabil** | Penyedia exact menerima paket dan Pakta Integritas; waktu simulasi berasal dari jadwal paket pada Sesi #30. |
| 5 | **PASS / stabil** | Seluruh pertanyaan Penyedia dan jawaban Pokja tersimpan serta tervalidasi setelah reload. |
| 6 | **PASS / stabil** | Qualification dan offer dijalankan dalam dua batch serial; Surat Penawaran, teknis, harga Rp9,99 miliar, PPN, TKDN/PDN, dan dokumen unduhan tervalidasi. |
| 7 | **PASS / stabil** | Empat bagian evaluasi persisten, undangan cocok dengan pesan server, VMS terverifikasi, 7/7 checklist pembuktian persisten, dan kolom B menunjukkan `TERBUKTI`. Rerun tahap 3–4 juga PASS. |
| 8 | **BLOCKED aplikasi** | Automation mencapai paket/provider exact dan grid negosiasi, lalu berhenti aman karena kontrol Klarifikasi Teknis dan upload BAHN tidak tersedia pada build staging yang diuji. Harga dan manifest tidak dimutasi. |
| 9 | **Siap kode / belum live** | Provider-chain, upload BAHP, marker pemenang, tiga approval unik, idempotensi, dan revision CAS sudah dijaga. Live E2E menunggu Flow 8 valid. |
| 10 | **Siap kode / belum live** | Kronologi Pengumuman, identitas pemenang, nomor/tanggal SPPBJ, delapan field readback, serta CAS sudah diuji secara lokal. Live E2E menunggu Flow 8–9. |
| 11 | **Siap kode / belum live** | Sesi privat 30–39, draf, undangan, dua tanda tangan, dan status terminal memiliki guard. Live E2E menunggu paket sah dari Flow 10. |

Dengan hasil tersebut, **Flow 1–7 dinyatakan stabil untuk dijalankan lewat CLI
secara serial** pada baseline staging yang diuji. Flow 8–11 belum boleh disebut
stabil live sampai capability Flow 8 tersedia dan rantai berikutnya benar-benar
dijalankan pada paket yang sama. Kesimpulan Flow 1–7 didukung satu
paket yang sama dari `SENT_TO_UKPBJ` sampai `FLOW6_SUBMISSION_COMPLETED`, bukan
gabungan beberapa paket. Tetap jalankan preflight sebelum mutasi dan jangan
menjalankan dua proses pada sesi yang sama.

Evidence live disimpan lokal di:

- `outputs/qa-runs/2026-09-02T04-25-24-058Z-82006` — Flow 1 PASS, Flow 2 gagal sebelum patch navigasi.
- `outputs/qa-runs/2026-09-02T04-29-35-372Z-84810` — Flow 2 PASS; run diagnostik Flow 3 mengungkap pencarian DataTables belum terpicu.
- `outputs/qa-runs/2026-09-02T05-24-26-932Z-12651` — Flow 3, Flow 4, dan Flow 5 PASS; Flow 6 menemukan urutan file spec yang tidak deterministik.
- `outputs/qa-runs/2026-09-02T05-40-25-697Z-23136` — Flow 6 PASS setelah qualification dan offer dipisahkan menjadi batch serial.
- `outputs/qa-runs/2026-09-02-flow1-6-stability-report` — QA report konsolidasi, root-cause analysis, dan keputusan kesiapan push.
- `outputs/qa-runs/2026-09-02-flow7-deep-validation` — artefak live, rerun idempotensi, dan QA report Flow 7.
- `outputs/qa-runs/2026-09-03-flow8-deep-validation` — QA report Flow 8; berhenti aman sebelum mutasi karena capability Klarifikasi Teknis dan BAHN tidak tersedia.
- `outputs/qa-runs/2026-09-03-flow9-hardening` — validasi kode, kontrak DOM, dan guard integritas Flow 9.
- `outputs/qa-runs/2026-09-03-flow10-hardening` — validasi kronologi Pengumuman dan persistensi SPPBJ Flow 10.
- `outputs/qa-runs/2026-09-03-flow11-session-hardening` — validasi sesi privat serta gate penandatanganan Flow 11.

Ringkasan perubahan, hasil validasi, batas commit, dan blocker rilis tersedia
di [`packages/web-automation/spse/RELEASE-NOTES-FLOW-1-11.md`](RELEASE-NOTES-FLOW-1-11.md).

### Perubahan automation yang sudah diterapkan

- Login Kepala UKPBJ dikunci ke organisasi default `KOTA CIREBON`.
- Sesi CLI Flow 4–6 dibatasi ke Sesi privat `30–39`, memakai lock atomik agar
  dua proses tidak memutasi sesi yang sama.
- Runner menyediakan preflight, status/revision boundary, `--resume`, dan
  validasi package ID exact antarfow.
- Nama paket kembali memakai nomor berurutan (`[071]`, `[072]`, dan seterusnya);
  preflight/dry-run tidak menaikkan counter.
- Jadwal menerima tanggal/waktu identik untuk Pembukaan, Evaluasi, Pembuktian,
  Klarifikasi/Negosiasi, dan Penetapan. Pengumuman wajib dimulai setelah waktu
  selesai Penetapan Pemenang.
- Jadwal paket baru memakai tanggal kalender `Asia/Jakarta`: Pemberian
  Penjelasan H-2, Upload Dokumen Penawaran H-1, Evaluasi pada hari eksekusi,
  dan enam tahap berikutnya berurutan mulai H+1. Tanggal Sesi Default SPSE
  tidak lagi dijadikan anchor pembuatan jadwal.
- Flow 2 dan Flow 3 mencari nama exact pada tabel lebih dulu dan hanya memakai
  direct URL dari manifest jika endpoint tersebut sah untuk role. Flow 3 memicu
  `keyup` dan menunggu response pencarian DataTables exact; endpoint edit milik
  PPK/UKPBJ tidak lagi dipakai sebagai fallback Pokja.
- Flow 6 dipisahkan menjadi dua batch Playwright serial agar qualification
  selalu selesai sebelum offer, terlepas dari pengurutan nama file Playwright.
- Flow 7 memakai provider authoritative dari manifest, sesi privat 30–39,
  lock sesi atomik, preflight otomatis, locator exact pada row provider,
  prerequisite evaluasi, mutation response, reload/readback, serta
  compare-and-set revision manifest. Rerun dengan state semantik identik tidak
  lagi membuat revision/history palsu.
- Undangan Flow 7 memakai native value setter agar widget datepicker tidak
  menggabungkan nilai lama; persistensi dibaca dari pesan server terbaru.
- Pembuktian Flow 7 mencakup konfirmasi VMS dan 7/7 checklist
  `checklist_pembuktian`; status `TERBUKTI` dibaca dari kolom B overview.
- Semua report per eksekusi dirapikan di `outputs/qa-runs/<run-id>` lengkap
  dengan summary, snapshot manifest, screenshot, video, trace, dan HTML report.
- Kontrak DOM Flow 7 diuji dari fixture HTML, matrix canary mencakup sesi batas
  30/39 serta skenario negatif, dan report yang akan dipublikasikan wajib lolos
  `npm run check:spse:artifacts -- <path>` agar token, cookie, email, serta ID
  paket tidak terbawa ke Git.
- Validasi penawaran mencakup batas HPS, PPN, TKDN/PDN, serta skenario nilai
  penawaran 80% sampai 10% dari HPS.

Flow 1 standalone menyimpan manifest default sebagai `packages/web-automation/spse/runtime/packages/<package-id>.json`; runner serial memakai nama unik `flow1-6-<timestamp>-<pid>.json` dan meneruskan path tersebut otomatis ke Flow 2–6. Folder runtime diabaikan Git karena berisi state lokal.

Panduan visual lengkap dengan screenshot setiap tindakan tersedia di [`packages/web-automation/docs/visual-guide-flow1-6-20260821/README.md`](../docs/visual-guide-flow1-6-20260821/README.md). Panduan tersebut memakai satu eksekusi headed terbaru dari Flow 1 sampai Flow 6.

## Persiapan

Prasyarat:

- Node.js 20 atau lebih baru.
- VPN dan akses ke environment SPSE.
- Akun test PPK, Kepala UKPBJ, tiga anggota Pokja, dan Penyedia.
- RUP yang sesuai dengan skenario Flow 1.

Instal dependency dan browser:

```bash
npm install
npx playwright install chromium
```

Semua perintah dalam panduan ini dijalankan dari root repository.

## Setup environment

Salin template:

```bash
cp .env.example .env
```

Isi `.env` lokal berikut. Jangan commit credential aktual.

```dotenv
ENV=SIT

# PPK untuk re-login/SSO Flow 1
SPSE_PPK_USERNAME=<email-ppk>
SPSE_PPK_PASSWORD=<password-ppk>

# Flow 1 khusus Pengadaan Langsung -> Pejabat Pengadaan
# Menggunakan SPSE_PPK_USERNAME/SPSE_PPK_PASSWORD canonical di atas.
# SPSE_PPK_PP_RUP_INDEX=1

# Flow 2
SPSE_UKPBJ_USERNAME=<email-kepala-ukpbj>
SPSE_UKPBJ_PASSWORD=<password-kepala-ukpbj>
SPSE_UKPBJ_ORGANIZATION=KOTA CIREBON
# Nama exact opsional; jika kosong digunakan index 1-based
SPSE_POKJA_NAME=Cirebon Pokja Trial
# SPSE_POKJA_INDEX=1

# Flow 3 dan jawaban Pokja pada Flow 5
SPSE_POKJA_1_USERNAME=<email-pokja-1>
SPSE_POKJA_1_PASSWORD=<password-pokja-1>
# SPSE_POKJA_1_DISPLAY_NAME=<nama-pokja-1-di-ui>
SPSE_POKJA_2_USERNAME=<email-pokja-2>
SPSE_POKJA_2_PASSWORD=<password-pokja-2>
SPSE_POKJA_3_USERNAME=<email-pokja-3>
SPSE_POKJA_3_PASSWORD=<password-pokja-3>

# Flow 4-6
SPSE_PROVIDER_USERNAME=<email-penyedia>
SPSE_PROVIDER_PASSWORD=<password-penyedia>
# SPSE_PROVIDER_DISPLAY_NAME=<nama-penyedia-di-ui>

# Hanya untuk spec manual/resume; runner serial mengisi path otomatis
# SPSE_PACKAGE_MANIFEST=/absolute/path/to/package-manifest.json

# Opsional: lokasi output manifest Flow 1
# SPSE_OUTPUT_PACKAGE_MANIFEST=/absolute/path/to/package-manifest.json

# Browser dan screenshot panduan
# Kosong memakai Chromium yang diinstal Playwright
SPSE_BROWSER_CHANNEL=
SLOW_MO=300
VIEWPORT_WIDTH=1470
VIEWPORT_HEIGHT=900
SPSE_GUIDE_CAPTURE=false
SPSE_GUIDE_FLOW_PATTERN=flow-{flow}
SPSE_GUIDE_DIR=/absolute/path/to/screenshots
```

Base URL dan akun PPK utama dibaca dari file lokal sesuai nilai `ENV`:

- `ENV=SIT` → `packages/common-module/config/env.sit.json`
- `ENV=UAT` → `packages/common-module/config/env.uat.json`

Format file:

```json
{
  "SPSE_PLATFORM": {
    "BASE_URL": "https://pengadaan-stg-2.eproc.dev/spse/",
    "USER": {
      "PPK": {
        "username": "<email-ppk>",
        "password": "<password-ppk>"
      }
    }
  }
}
```

Pastikan login ulang tetap menuju SPSE 2. `.env` dan JSON berisi credential harus tetap lokal.

## Konfigurasi data test Flow 1–6

Credential dan path manifest diatur melalui `.env`. Default serta konten bisnis kompleks berada di `packages/web-automation/spse/fixtures/data`; nilai sederhana Flow 5–6 seperti sesi, waktu, selection, file, dan harga juga dapat dioverride dari `.env`. Jangan menulis email atau password langsung di fixture.

### Flow 1 — data paket PPK

Fixture utama: `packages/web-automation/spse/fixtures/data/non-tender.data.js`.

Gunakan factory umum untuk membuat skenario tanpa memutasi object bersama:

```js
const data = createNonTenderTestData({
  satkerQuery: 'DINAS KESEHATAN',
  metodeLabel: 'Penunjukan Langsung',
  jenisPengadaanLabel: 'Pengadaan Barang',
  rupName: null,
  rupIndex: 1,
  minimumPagu: 10_000_000_000,
});
```

Arti field:

| Field | Kegunaan |
| --- | --- |
| `metodeLabel` | `Penunjukan Langsung` atau `Pengadaan Langsung`. |
| `jenisPengadaanLabel` | Contoh: `Pengadaan Barang`, `Pekerjaan Konstruksi`, atau `Jasa Lainnya`. |
| `satkerQuery` | Teks pencarian Satuan Kerja. Gunakan nama yang muncul di UI. |
| `rupName` | Nama RUP exact. Isi `null` bila pemilihan dilakukan berdasarkan indeks/filter. |
| `rupIndex` | Urutan RUP, dimulai dari `1`. Dipakai jika `rupName` tidak ditentukan. |
| `tahun` | Input tahun RUP yang akan dipilih; hasilnya tersedia sebagai `selection.tahun`. |
| `kbkiItems` | Input array HPS/KBKI; hasilnya tersedia sebagai `package.kbkiItems`. |
| `requiresKbki` | Boolean yang menentukan apakah Flow 3 wajib menambahkan KBKI kualifikasi. Default Pengadaan Barang biasa adalah `false`; skenario canonical mengaturnya `true`. |
| `preparationDocument` | Path input dokumen persiapan; hasilnya tersedia sebagai `documents.preparation`. |
| `notaDinasDocument` | Path input Nota Dinas PPK; hasilnya tersedia sebagai `documents.notaDinasPpk`. |

Rincian HPS/KBKI dikonfigurasi melalui input top-level `kbkiItems`:

```js
kbkiItems: [{
  jenisBarang: 'pipa',
  satuan: 'pcs',
  harga: 10_000_000,
  keterangan: 'Data test HPS',
  query: 'pipa',
  selectText: 'Pipa/ slang kain',
}]
```

- `harga` adalah `number` dalam Rupiah; gunakan pemisah `_` di source agar mudah dibaca.
- Total HPS tidak boleh melebihi pagu RUP.
- Untuk Pengadaan Barang biasa, isi KBKI hanya jika memang diwajibkan skenario.
- Konfigurasikan dokumen melalui input `preparationDocument` dan `notaDinasDocument`; hasil factory tersedia sebagai `documents.preparation` dan `documents.notaDinasPpk`.

Override sederhana untuk **spec Flow 1 generik** tanpa mengubah fixture (runner canonical tidak membaca kedua variable ini):

```dotenv
SPSE_METODE_PEMILIHAN=Penunjukan Langsung
SPSE_JENIS_PENGADAAN=Pengadaan Barang
```

Skenario canonical Dinas Kesehatan dan HPS Rp10 miliar dibuat oleh `createHealthGoodsDirectAppointmentData` dan diekspos sebagai fixture `healthGoodsDirectAppointmentData` pada `packages/web-automation/spse/fixtures/base.fixture.js`. Alias lama `nonTenderHealthConstructionData` hanya dipertahankan sementara untuk kompatibilitas. Skenario Pejabat Pengadaan berada pada `nonTenderPPData` di file yang sama.

### Flow 2 — data Kepala UKPBJ

Fixture: `packages/web-automation/spse/fixtures/data/ukpbj-approval.data.js`.

Data paket tidak diisi ulang. Flow 2 wajib memakai manifest Flow 1:

```dotenv
SPSE_PACKAGE_MANIFEST=/absolute/path/to/manifest-flow-1.json
SPSE_POKJA_NAME=Cirebon Pokja Trial
SPSE_POKJA_INDEX=1
```

- Gunakan `SPSE_POKJA_NAME` untuk memilih nama exact.
- `SPSE_POKJA_INDEX` hanya fallback dan dimulai dari `1`.
- File Nota Dinas ditentukan oleh `documents.assignment`. Default-nya `packages/common-module/fixtures/documents/datatest.pdf`.
- Jika ingin memakai file lain, ubah `documentPath` di fixture ke file test yang valid dan pastikan formatnya PDF.
- Jangan mengubah `packageId`, `packageName`, atau status langsung saat Flow 2 sedang berjalan.

### Flow 3 — jadwal, kualifikasi, dan Pokja

Fixture: `packages/web-automation/spse/fixtures/data/pokja-approval.data.js`.

Bagian yang dapat dikonfigurasi:

```js
schedule: {
  evaluationStageIndex: 2,
  stageCount: 9,
  startHour: 8,
  endHour: 16,
  timeZone: 'Asia/Jakarta',
},
businessQualification: 'Kecil',
qualification: {
  source: 'KBLI',
  query: 'makan',
  classification: /1075\s*-\s*Industri Makanan/i,
  administrativeIndexes: [4],
  technicalIndexes: [],
  kbkiQuery: 'b',
},
offerValidityDays: 90,
```

| Field | Kegunaan |
| --- | --- |
| `evaluationStageIndex` | Posisi Evaluasi pada jadwal. Nilai `2` menempatkan Pemberian Penjelasan H-2, Upload H-1, dan Evaluasi hari ini. |
| `stageCount` | Jumlah tahap jadwal; Penunjukan Langsung memakai sembilan tahap. |
| `startHour` / `endHour` | Jam mulai dan selesai setiap tahap. |
| `timeZone` | Zona kalender anchor. Default canonical adalah `Asia/Jakarta`. |
| `businessQualification` | Kualifikasi usaha yang dipilih. |
| `administrativeIndexes` | Indeks checkbox persyaratan administrasi. |
| `technicalIndexes` | Indeks checkbox teknis. Gunakan `[]` untuk Pengadaan Barang biasa. |
| `kbkiQuery` | Query KBKI. Skenario canonical memakai `obat`; gunakan `null` hanya jika manifest tidak mewajibkan KBKI. |
| `offerValidityDays` | Masa berlaku penawaran dalam hari. |

Konfigurasi tambahan:

- `offerDocument`: indeks persyaratan dokumen penawaran.
- `sdpNumber`: nomor SDP.
- `invitation`: tempat, peralatan, dan peserta undangan.
- `provider.query`: kata pencarian Penyedia; `provider.index` dimulai dari `0`.
- `documents.sdp`, `documents.invitation`, dan `documents.minutes`: file PDF data test.

Untuk Pengadaan Barang, fixture memakai persyaratan administrasi `[4]` dan teknis `[]`. Nilai `kbkiQuery` mengikuti `manifest.requiresKbki`: paket canonical Flow 1 bernilai `true`, mencari kata `obat`, klik **Tambah** pada hasil KBKI, lalu menyimpan; paket barang biasa yang tidak mensyaratkan KBKI menggunakan `null`.

### Flow 4 — data Penyedia

Flow 4 memakai manifest Flow 3 serta factory
`packages/web-automation/spse/fixtures/data/flow4.data.js`. Tanggal sesi tidak
ditulis di fixture; automation membacanya dari baris jadwal tahap paket:

```dotenv
SPSE_PACKAGE_MANIFEST=/absolute/path/to/manifest-yang-sama.json
SPSE_PROVIDER_USERNAME=<email-penyedia-yang-dipilih-flow-3>
SPSE_PROVIDER_PASSWORD=<password-penyedia>
# Opsional; default 25 dan Pemberian Penjelasan.
SPSE_FLOW4_SESSION_NUMBER=25
SPSE_FLOW4_STAGE_NAME=Pemberian Penjelasan
```

`SPSE_PROVIDER_USERNAME` harus merupakan Penyedia yang dipilih pada `provider.query`/`provider.index` di Flow 3. Jika berbeda, paket tidak akan muncul pada **Beranda → Non Tender** akun tersebut.

Flow 4 membuka `/spse/nontender/{id}/jadwal`, membaca atribut waktu WIB tahap
yang dipilih, lalu menyetel sesi ke titik tengah rentang tersebut. Dengan
demikian perubahan tanggal Flow 3 tidak perlu disalin manual ke Flow 4.

### Flow 5 — pertanyaan dan jawaban

Factory: `createFlow5Data` di `packages/web-automation/spse/fixtures/data/flow5.data.js`.

```js
const scenario = createFlow5Data({
  sessionNumber: 25,
  questions: [
    {
      document: 'Dokumen Pemilihan',
      chapter: 'Ruang Lingkup Pekerjaan',
      text: 'Isi pertanyaan yang relevan dengan paket.',
      attachment: attachmentPath,
    },
  ],
  answers: [
    'Jawaban Pokja untuk pertanyaan pada indeks yang sama.',
  ],
});
```

- `sessionNumber` adalah slot Sesi Pelatihan yang digunakan, default `25`.
- Waktu sesi secara default dibaca dari jadwal `Pemberian Penjelasan` paket dan dipilih pada titik tengah rentang mulai–selesai.
- `explanationTime` bersifat opsional untuk diagnostik. Jika diisi, formatnya `DD-MM-YYYY HH:mm`; rentang jadwal paket tetap dibaca dan direkam sebagai evidence.
- Setiap pertanyaan membutuhkan `document`, `chapter`, dan `text`.
- `attachment` opsional; hapus field tersebut untuk pertanyaan tanpa lampiran.
- Jumlah `answers` harus sama dengan jumlah `questions`; jawaban indeks `0` menjawab pertanyaan indeks `0`.
- Gunakan teks yang relevan dengan jenis paket. Jangan memakai jawaban konstruksi untuk paket Pengadaan Barang.

Override yang tersedia tanpa mengubah source:

| Environment | Contoh | Kegunaan |
| --- | --- | --- |
| `SPSE_FLOW5_SESSION_NUMBER` | `25` | Sesi default latihan. |
| `SPSE_FLOW5_STAGE_NAME` | `Pemberian Penjelasan` | Nama tahap sumber jadwal; biasanya tidak perlu diubah. |
| `SPSE_FLOW5_EXPLANATION_TIME` | `23-08-2026 10:00` | Override waktu opsional untuk diagnostik. |
| `SPSE_FLOW5_QUESTION_COUNT` | `5` | Banyak pertanyaan/jawaban yang digunakan dari fixture. |
| `SPSE_FLOW5_ATTACHMENT_COUNT` | `2` | Banyak pertanyaan awal yang memakai lampiran. |
| `SPSE_FLOW5_ATTACHMENT_FILE` | `/data/lampiran.pdf` | File PDF/ZIP pengganti untuk lampiran. |

### Flow 6 — pilihan Data Kualifikasi

Factory: `createFlow6Data` di `packages/web-automation/spse/fixtures/data/flow6.data.js`.

```js
const scenario = createFlow6Data({
  sessionNumber: 25,
  qualification: {
    businessPermits: 'all',
    personnel: 'all',
    experience: 'all',
    ongoingWork: 'all',
    equipment: 'all',
    otherRequirementFile: testDocument,
  },
  offer: {
    technicalFile: testDocument,
    priceRequirementFiles: [testDocument, null],
    priceBeforeVat: 9_000_000_000,
    vatPercent: 11,
    tkdnPercent: 20,
  },
});
```

Cara memilih data pada setiap kelompok:

```js
businessPermits: 'all', // pilih seluruh baris
personnel: [0],         // hanya baris pertama
experience: [0, 2],    // baris pertama dan ketiga
ongoingWork: [],        // tidak memilih baris
```

- Indeks dimulai dari `0` dan mengikuti urutan data yang tampil pada akun Penyedia.
- `sessionNumber` adalah slot Sesi Pelatihan yang digunakan, default `25`.
- Waktu sesi otomatis mengikuti jadwal `Upload Dokumen Penawaran` paket.
- `offerTime` hanya diperlukan sebagai override diagnostik opsional.
- `otherRequirementFile` dan `technicalFile` harus menunjuk file test yang tersedia.
- Jalankan `flow6-inspect.spec.js` dahulu ketika struktur form atau data SIKaP/VMS berubah.

`technicalFile` dapat berupa satu file untuk semua persyaratan, array sesuai urutan kontrol, atau pemetaan agar file berbeda mudah dipelihara:

```js
technicalFile: {
  defaultFile: testDocument,
  byRequirementId: { 101: technicalZip },
  byRequirementName: { Brosur: brochurePdf },
}
```

Semua field Flow 6 juga dapat dioverride dari `.env` dengan awalan `SPSE_FLOW6_`. Daftar lengkap dan format selection (`all`, `none`, `0,2`, atau `[0,2]`) tersedia di `.env.example`.

### Checklist sebelum eksekusi

1. Pastikan VPN aktif dan `BASE_URL` menuju SPSE 2.
2. Pastikan RUP, Satker, metode, jenis pengadaan, pagu, dan HPS Flow 1 saling sesuai.
3. Pastikan Pokja di Flow 2 sama dengan tiga akun Pokja pada Flow 3.
4. Pastikan Penyedia yang dipilih Flow 3 sama dengan credential Flow 4–6.
5. Gunakan satu `SPSE_PACKAGE_MANIFEST` yang sama untuk Flow 2–6.
6. Biarkan override waktu kosong agar Flow 4–11 mengikuti jadwal paket secara otomatis; isi hanya untuk diagnostik QA.
7. Pastikan seluruh path dokumen menunjuk file yang ada dan berformat sesuai.

## Pola menjalankan test

Mode headed direkomendasikan agar proses dapat dipantau:

```bash
npm run test:spse:headed -- <file-spec> --project=spse --workers=1
```

Mode headless:

```bash
npm run test:spse -- <file-spec> --project=spse --workers=1
```

Gunakan `--workers=1` karena Flow 1–6 mengubah paket dan manifest yang sama secara berurutan.

## Flow 1 — PPK membuat paket

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/create-non-tender.spec.js \
  --project=spse --workers=1
```

Tahapan:

1. Login sebagai PPK.
2. Buka **Daftar Paket → Non Tender → Buat Paket**.
3. Pilih Satuan Kerja, Metode Pemilihan, Jenis Pengadaan, dan RUP.
4. Isi nama paket serta rincian HPS/KBKI sesuai fixture.
5. Upload dokumen persiapan.
6. Pilih pejabat tujuan dan kirim paket.
7. Validasi notifikasi penyimpanan dan tulis manifest.

Default spec generik dapat diubah dengan `SPSE_METODE_PEMILIHAN` dan `SPSE_JENIS_PENGADAAN`. Skenario canonical runner—Dinas Kesehatan, Pengadaan Barang, Penunjukan Langsung, pagu di atas Rp10 miliar, dan HPS Rp10 miliar—menggunakan:

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/create-health-construction-non-tender.spec.js \
  --project=spse --workers=1
```

Skenario Pengadaan Langsung yang dikirim kepada Pejabat Pengadaan:

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/create-non-tender-pp.spec.js \
  --project=spse --workers=1
```

Setelah berhasil, salin path manifest dari hasil test ke `SPSE_PACKAGE_MANIFEST`. Flow 2 hanya menerima Penunjukan Langsung berstatus `SENT_TO_UKPBJ`.

## Flow 2 — Kepala UKPBJ mengirim ke Pokja

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/approve-health-construction-ukpbj.spec.js \
  --project=spse --workers=1
```

Gunakan `approve-non-tender-ukpbj.spec.js` hanya untuk skenario Flow 1 generik; runner canonical memakai spec di atas agar jenis pengadaan, Satker, HPS, upload, dan bukti penerusan ikut divalidasi.

1. Login sebagai Kepala UKPBJ.
2. Buka paket berdasarkan ID dan nama exact dari manifest.
3. Periksa dan tandai dokumen persiapan lengkap.
4. Pilih Pokja dengan `SPSE_POKJA_NAME`; indeks menjadi fallback.
5. Upload Nota Dinas KUPPBJ (`datatest.pdf`).
6. Kirim email ke Pokja dan simpan.
7. Validasi pesan berhasil dan status `SENT_TO_POKJA`.

Flow resumable: data yang sudah tersimpan tidak diproses ulang. Untuk menguji upload Nota Dinas saja:

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/upload-ukpbj-note.spec.js \
  --project=spse --workers=1
```

## Flow 3 — persetujuan tiga anggota Pokja

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/approve-non-tender-pokja.spec.js \
  --project=spse --workers=1
```

1. Setiap Pokja login dalam browser context terpisah.
2. Pokja pertama melengkapi sembilan jadwal, Persyaratan Kualifikasi, Dokumen Penawaran, SDP, undangan, berita acara, dan Penyedia.
3. Untuk **Pengadaan Barang biasa**, persyaratan teknis/KBKI tidak dipilih otomatis. KBKI hanya diisi jika dokumen memang mensyaratkannya.
4. Ketiga anggota menyetujui Pakta Integritas berurutan.
5. Status bergerak `POKJA_1_APPROVED` → `POKJA_2_APPROVED` → `POKJA_APPROVED`.

Jika gagal pada anggota kedua/ketiga, jalankan ulang. Anggota yang sudah tercatat akan dilewati.

## Flow 4 — Penyedia menerima paket

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/accept-non-tender-provider.spec.js \
  --project=spse --workers=1
```

1. Login sebagai Penyedia.
2. Buka **Beranda → Non Tender**.
3. Cari dan buka paket berdasarkan manifest.
4. Baca jadwal **Pemberian Penjelasan** langsung dari paket yang dipilih.
5. Aktifkan sesi latihan (default **25**) dan set waktunya otomatis ke titik
   tengah rentang jadwal tersebut.
6. Baca Pakta Integritas lalu klik **Setuju & Ikut Paket**.
7. Kembali ke Beranda/Non Tender dan validasi paket sudah masuk.
8. Status menjadi `ACCEPTED_BY_PROVIDER`.

Flow 4 tidak membutuhkan tanggal hard-coded. Nomor sesi dapat dioverride dengan
`SPSE_FLOW4_SESSION_NUMBER`; tahap sumber jadwal dapat dioverride dengan
`SPSE_FLOW4_STAGE_NAME` bila skenario QA membutuhkannya.

## Flow 5 — Pemberian Penjelasan

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/flow5-explanation.spec.js \
  --project=spse --workers=1
```

1. Penyedia login dan mengaktifkan sesi default **25** sesuai jadwal Pemberian Penjelasan.
2. Penyedia membuka paket dari Beranda → Non Tender.
3. Kirim lima pertanyaan; dua menggunakan lampiran.
4. Validasi counter dan download lampiran oleh Penyedia.
5. Pokja login, mengaktifkan sesi 25, dan membuka paket yang sama.
6. Pokja memberi lima jawaban detail.
7. Validasi counter dan download lampiran oleh Pokja.
8. Status menjadi `FLOW5_EXPLANATION_COMPLETED`.

Pertanyaan, jawaban, sesi, dan tahap dapat diubah di `packages/web-automation/spse/fixtures/data/flow5.data.js`. Waktu berasal dari jadwal paket; override manual tersedia lewat `.env` bila diperlukan.

## Flow 6 — Upload Dokumen Penawaran (kualifikasi + teknis + harga)

Inspeksi form tanpa mengirim:

```bash
npm run test:spse:flow6:inspect -- --headed
```

Kirim Data Kualifikasi terlebih dahulu:

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/flow6-qualification.spec.js \
  --project=spse --workers=1
```

1. Penyedia login dan mengaktifkan sesi 25 sesuai jadwal Upload Dokumen Penawaran.
2. Buka paket dari Beranda → Non Tender.
3. Pilih Izin Usaha, Personel, Pengalaman, Pekerjaan Berjalan, dan Peralatan.
4. Upload dokumen persyaratan lain menggunakan data test.
5. Kirim Data Kualifikasi dan validasi penyimpanan.
6. Status kualifikasi menjadi terkirim.

Konfigurasi ada di `packages/web-automation/spse/fixtures/data/flow6.data.js`. Nilai `'all'` memilih seluruh data; array seperti `[0]` memilih hanya data pertama.

Kirim bagian penawaran:

```bash
npm run test:spse:headed -- \
  spse/tests/e2e/flow6-offer.spec.js \
  --project=spse --workers=1
```

1. Isi masa berlaku Surat Penawaran (fixture default: 90 hari) dan setujui.
2. Upload setiap persyaratan teknis yang tampil; default memakai `datatest.pdf`, sedangkan fixture dapat memetakan file per ID/nama persyaratan.
3. Isi harga sebelum PPN; sistem menghitung PPN 11% dan menolak nilai di atas HPS.
4. Isi TKDN/PDN 0–100% dan upload lampiran harga bila diperlukan.
5. Simpan, klik **Kirim Penawaran**, lalu validasi status Surat Penawaran, Teknis, dan Harga menjadi **Sudah Kirim**.
6. Validasi download dokumen harga dan catat bukti elektronik bila ditampilkan oleh UI.
7. Status akhir menjadi `FLOW6_SUBMISSION_COMPLETED`.

Pada eksekusi staging terbaru, nilai sebelum PPN Rp9.000.000.000 + PPN 11% Rp990.000.000 = Rp9.990.000.000, masih di bawah HPS Rp10.000.000.000. UI saat ini belum menampilkan link TTE/Bukti Penyampaian; manifest mencatatnya sebagai `NOT_EXPOSED_BY_CURRENT_UI`.

## Menjalankan Flow 1–6 berurutan

Gunakan runner serial agar seluruh flow memakai satu manifest yang sama dan
selalu dijalankan dengan satu worker tanpa retry level test:

```bash
npm run test:spse:flow1-6 -- --preflight --session 30
npm run test:spse:flow1-6 -- --headed --session 30
```

Runner ini memakai skenario Flow 1 Dinas Kesehatan, Pengadaan Barang,
Penunjukan Langsung, pagu di atas Rp10 miliar, dan HPS Rp10 miliar.
Login Kepala UKPBJ memakai organisasi `KOTA CIREBON` secara default. Runner
memakai satu sesi privat `30–39` secara konsisten untuk Flow 4–6; defaultnya
Sesi #30 dan dapat dipilih melalui `--session`.

Runner membuat manifest baru ketika dimulai dari Flow 1. Untuk melanjutkan
paket yang sudah ada, berikan manifest dan rentang flow:

```bash
npm run test:spse:flow1-6 -- \
  --from 3 --to 6 \
  --manifest /absolute/path/package-manifest.json \
  --headed
```

Pilihan yang lebih aman adalah membiarkan runner menentukan boundary dari
status manifest:

```bash
npm run test:spse:flow1-6 -- \
  --resume \
  --manifest /absolute/path/package-manifest.json \
  --session 30
```

`--resume` tidak dapat digabungkan dengan `--from` dan mewajibkan path
manifest eksplisit. Ketika Flow 4–6 termasuk dalam rentang eksekusi, runner
membuat lock atomik per endpoint dan nomor sesi. Invocation kedua pada sesi
yang sama akan ditolak; lock proses yang sudah mati dipulihkan otomatis.

Setiap eksekusi browser menghasilkan satu folder audit di
`outputs/qa-runs/<run-id>/`. Folder tersebut berisi `summary.md`,
`summary.json`, snapshot manifest, serta folder `flow-1` sampai `flow-6` yang
masing-masing menyimpan HTML report, JSON result, video, screenshot, dan trace
yang tersedia. Summary tetap disimpan ketika run gagal.

Gunakan `--preflight` untuk memeriksa URL staging, kredensial, file upload,
data scenario, dan sesi tanpa mutasi paket. Gunakan `--dry-run` untuk melihat
urutan tujuh spec tanpa menjalankan browser.
Daftar opsi lengkap tersedia melalui
`npm run test:spse:flow1-6 -- --help`.

## Menjalankan sembilan tahap jadwal berurutan

Setelah paket diterima Penyedia pada Flow 4, jalankan seluruh sembilan tahap
Penunjukan Langsung menggunakan satu manifest yang sama:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --headed
```

Runner membaca jadwal aktual paket. Tahap 3–9 memakai satu sesi privat #30
secara default dan dapat diubah ke #30–39 melalui opsi `--session`. Nomor yang
sama diteruskan ke Flow 7 sampai Flow 11 serta dilindungi lock sesi:

1. Pemberian Penjelasan.
2. Upload Dokumen Penawaran.
3. Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga.
4. Pembuktian Kualifikasi.
5. Klarifikasi dan Negosiasi Teknis dan Harga.
6. Penetapan Pemenang.
7. Pengumuman Pemenang.
8. Surat Penunjukan Penyedia Barang/Jasa.
9. Penandatanganan Kontrak.

Tahap 3 menjadi gate awal Flow 7 dan tahap 7 menjadi gate awal Flow 10,
sehingga nomor Flow lama tidak berubah. Untuk resume gunakan
`--from-stage <1-9>` dan `--to-stage <1-9>`. Periksa urutan tanpa membuka
browser menggunakan `--dry-run`. Resume melewati Tahap 3 atau 7 ditolak jika
evidence Evaluasi atau Pengumuman belum tersimpan pada manifest.

Untuk mengecek paket yang sudah berada pada tahap lanjut tanpa replay mutasi,
gunakan `--verify-only`, misalnya:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --from-stage 1 \
  --to-stage 8 \
  --verify-only
```

Mode ini membaca dan memvalidasi evidence manifest saja; browser, sesi
pelatihan, dan aplikasi SPSE tidak diubah.

Flow 9 memvalidasi provider secara konsisten dari manifest, mewajibkan kontrol
upload BAHP, marker terminal pemenang, dan tepat tiga persetujuan Pokja unik.
Locator provider dan endpoint mutasi harus exact; transisi manifest memakai
revision compare-and-set dan rerun identik tidak menambah revision.

Flow 10 memastikan Pengumuman dimulai setelah Penetapan selesai, lalu membentuk
nomor/tanggal SPPBJ dari paket dan jadwal aktual. Penyimpanan baru dianggap
lulus setelah ID serta seluruh field utama SPPBJ cocok kembali pada detail dan
daftar server paket yang sama.

Isi akun Pokja, Penyedia, dan PPK di `.env`. Tahap 8–9 menggunakan
`SPSE_FLOW10_PPK_USERNAME`, `SPSE_FLOW10_PPK_PASSWORD`, serta organisasi exact
di `SPSE_FLOW10_PPK_ORGANIZATION`; credential `SPSE_PPK_PP_*` tetap didukung
sebagai fallback.

Tahap 9 **tidak** dianggap selesai setelah draf dan undangan kontrak. Runner
hanya lulus setelah tanda tangan PPK dan Penyedia serta status server
`SIGNED/SELESAI` tervalidasi, yang menghasilkan status manifest
`FLOW11_CONTRACT_SIGNED`. Jika kontrol Tanda Tangan/TTD/Privy belum tersedia,
guard berhenti tanpa mengubah manifest menjadi selesai.

Panduan pemetaan, resume, override, dan evidence tersedia di
[`packages/web-automation/spse/PANDUAN-SEMBILAN-TAHAP.md`](PANDUAN-SEMBILAN-TAHAP.md).

## Jalur Pejabat Pengadaan (PP) — discovery, belum E2E stabil

Update live **5 September 2026**: jalur PP belum boleh dinyatakan E2E stabil.
Paket baseline sesi #33 telah lulus konfigurasi jadwal lima tahap dan draft PP,
tetapi dibuat tanpa `Data Dukung HPS` PPK. Backend menolak backfill dokumen itu
setelah paket diserahkan. Flow 1 PP kini mengunggah Data Dukung HPS sebelum
memilih Pejabat Pengadaan dan mengirim pemberitahuan.

Flow 1 PP juga wajib mengaktifkan sesi privat `30–39` sebelum membuka
`/spse/rencananontender`. Waktu setup diturunkan satu jam sebelum tahap Upload,
sedangkan Evaluasi tetap pada hari eksekusi menurut `Asia/Jakarta`. Retest
paket baru belum selesai karena upstream staging mengembalikan HTTP 502 pada
route tersebut meskipun cookie sesi privat sudah terverifikasi. Isolasi ulang
menunjukkan hasil yang sama pada akun PPK jalur PP (sesi #37), akun PPK jalur
Pokja (sesi #38), akun PP tanpa sesi pelatihan, dan route saudara Tender
`/spse/rencana`. Jadi blocker berada pada service pembuatan paket/RUP staging,
bukan credential PP, sesi, locator, atau fixture metode. Flow PP berikutnya
harus dilanjutkan pada manifest paket baru setelah route pulih; status stabil
Flow 1–7 di bagian atas hanya berlaku untuk jalur Pokja.

Jalur PP dipisahkan dari runner Pokja. Baseline **Pengadaan Barang / Pengadaan
Langsung** yang diinspeksi memiliki lima tahap: Upload Dokumen Penawaran,
Pembukaan Dokumen Penawaran, Evaluasi Penawaran, Klarifikasi Teknis dan Negosiasi,
serta Penandatanganan Kontrak. Jangan menjalankan runner sembilan tahap Pokja
pada manifest PP atau menyatakan BAHP/SPPBJ tidak diperlukan hanya karena tidak
muncul sebagai baris jadwal.

Patch awal PP memperbaiki organisasi login menjadi default **KOTA CIREBON**
(terpisah dari satker RUP DINAS KESEHATAN), pemeriksaan HPS terhadap pagu sebelum
pembuatan draft, bukti HPS setelah reload, pemilihan PP berdasarkan nama exact,
serta pemeriksaan staging-2. Redirect SSO yang dikenal dari host non-staging
`/spse/home` dikoreksi satu kali ke home staging-2; path aksi tidak direplay.
Nama paket tetap menggunakan generator nomor berurutan bersama Pokja.

Flow 1 PP menyimpan **rencana**, bukan bukti simpan jadwal: Evaluasi pada hari
pembuatan menurut Asia/Jakarta, upload dan pembukaan lebih awal, tahap berikutnya
menyusul. `ppSchedulePlan.persisted=false` wajib tetap dibedakan dari jadwal
aktual server. Paket baseline telah membuktikan Flow 2 dan Flow 3, tetapi Flow 4
mutasi dan tahapan sesudahnya belum tervalidasi pada paket baru yang memiliki
Data Dukung HPS sejak Flow 1.

Navigasi Buat Paket sekarang membaca status HTTP sejak klik awal, meredaksi
query/cookie, mengelompokkan error otorisasi, route hilang, dan upstream gateway,
serta hanya melakukan retry terbatas pada HTTP 502/503/504. Diagnostic pembanding
bersifat opt-in agar dependency staging yang down tidak membuat suite CI lokal
selalu gagal:

```bash
SPSE_RUN_ROUTE_HEALTH=true npx playwright test \
  spse/tests/e2e/flow1-non-tender-route-health.spec.js \
  --project=spse --workers=1
```

Flow 1 memakai credential PPK canonical `SPSE_PPK_USERNAME/PASSWORD`; fixture
`userPPKPP` hanya alias dari akun tersebut dan tidak lagi membaca override akun
kedua. Flow 2, Flow 3, konfigurasi, dan kontrak jalur Pengadaan Langsung memakai
akun Pejabat Pengadaan dari `SPSE_PP_*`. UKPBJ hanya digunakan pada jalur
Penunjukan Langsung yang memang melewati Kepala UKPBJ, bukan jalur PP langsung.
Isikan credential lokal sesuai `.env.example`.

Akun PPK yang memiliki lebih dari satu persona pada KL/PD yang sama wajib
menentukan Satker. Jalur PP mengunci persona `KOTA CIREBON / DINAS PERHUBUNGAN /
PPK`; pencocokan organisasi dan role saja ditolak sebagai ambigu. Kunci Satker
ini dipertahankan ketika SSO melakukan retry atau re-authentication.
`ProcurementOfficerPage.inspectPage()` menyediakan inventaris kolom read-only
tanpa nilai input, dengan guard host dan identitas PP exact. Ini bukan runner E2E.

Status verifikasi, peta halaman, dan pekerjaan tersisa berada dalam satu folder:
[`outputs/qa-runs/2026-09-03-pp-discovery`](../../../outputs/qa-runs/2026-09-03-pp-discovery/QA-REPORT.md).
Belum ada paket PP baru yang selesai dibuat atau divalidasi sampai kontrak pada
discovery ini. Artifact live terbaru memuat screenshot, video, trace, HTTP status,
dan Cloudflare Ray ID; unit test tetap tidak dianggap pengganti bukti live.

## Screenshot, tools, dan troubleshooting

Aktifkan screenshot step-by-step:

```dotenv
SPSE_GUIDE_CAPTURE=true
SPSE_GUIDE_FLOW_PATTERN=flow-{flow}
SPSE_GUIDE_DIR=/absolute/path/to/output
```

Runner Flow 1–6 memberi nama folder `flow-1` sampai `flow-6`, sedangkan runner
sembilan tahap memakai `stage-1` sampai `stage-9`. Setiap langkah menyimpan
screenshot viewport beranotasi untuk panduan klik/input dan screenshot
`fullImage` bersih untuk pemeriksaan halaman penuh. Jika menjalankan satu spec
secara langsung, isi `SPSE_GUIDE_FLOW=flow-3` atau `stage-3` sesuai kebutuhan.

Opsi lanjutan: `SPSE_DEBUG_FLOW3=true` menyimpan screenshot debug Flow 3 dan `SPSE_USER_AGENT` mengganti user agent browser. Gunakan hanya ketika diperlukan karena opsi tersebut bukan bagian dari runner normal.

Pada CI, simpan username/password dan credential lain sebagai **Secrets**, sedangkan konfigurasi non-sensitif seperti `ENV`, nama/index Pokja, viewport, dan waktu skenario dapat disimpan sebagai **Variables**. Petakan keduanya ke nama environment `SPSE_*` yang sama dengan `.env.example`; jangan commit nilainya ke repository.

| Perintah | Kegunaan |
| --- | --- |
| `npm run lint:spse:check` | ESLint source SPSE tanpa mengubah source. |
| `npm run lint:spse:fix` | Terapkan autofix pada source SPSE yang masuk scope lint. |
| `npm run test:spse -- <spec>` | Menjalankan spec SPSE terpilih secara headless. Untuk alur stateful penuh gunakan runner serial. |
| `npm run test:spse:unit` | Unit test factory data dan state machine manifest. |
| `npm run test:spse:flow1-6 -- --dry-run` | Validasi urutan runner tanpa membuka browser. |
| `npm run test:spse:stages1-9 -- --manifest <path> --dry-run` | Validasi urutan seluruh sembilan tahap jadwal. |
| `npm run test:spse:stages1-9 -- --manifest <path> --from-stage 1 --to-stage 8 --verify-only` | Audit evidence tahap selesai tanpa browser atau mutasi. |
| `npm run test:spse:flow6:inspect -- --headed` | Inspeksi form Flow 6 tanpa mengirim penawaran. |
| `npm run test:spse:headed -- <file-spec>` | Menjalankan spec SPSE terpilih dengan browser terlihat. Jangan jalankan command headed tanpa filter karena akan mengumpulkan banyak flow stateful. |
| `npm run test:spse:ui` | Playwright UI. |
| `npm run report:spse` | Membuka report terbaru. |
| `npm run codegen:spse` | Playwright code generator. |
| `npm run capture:spse-upload` | Merekam request upload manual. |

- **Redirect login salah:** cek VPN dan pastikan `BASE_URL` adalah `https://pengadaan-stg-2.eproc.dev/spse/`.
- **Jadwal tidak aktif:** cek sesi default di bawah halaman, pilih sesi flow, dan cocokkan waktunya.
- **Manifest ditolak:** cek status terakhir dan pastikan semua flow memakai path yang sama.
- **Paket Penyedia tidak ditemukan:** buka melalui **Beranda → Non Tender**, bukan Paket Baru.
- **Nota Dinas belum upload:** pastikan PDF tampil dan tombol kirim email enabled sebelum Flow 2 selesai.
- **Pengadaan Barang:** jangan menambah KBKI/persyaratan teknis otomatis kecuali diwajibkan dokumen.
