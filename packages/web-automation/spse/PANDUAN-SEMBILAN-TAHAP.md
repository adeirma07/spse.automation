# Panduan Sembilan Tahap Penunjukan Langsung

Panduan ini menjalankan sembilan tahap jadwal Penunjukan Langsung pada satu
paket yang sama. Titik awalnya adalah paket yang telah disetujui Penyedia pada
Flow 4 dengan status manifest `ACCEPTED_BY_PROVIDER`. Seluruh tahap membaca
`procurementPackageId` dari manifest tersebut; jangan mengganti paket atau
mengedit `status`, `revision`, dan `history` secara manual di tengah proses.

> **Validasi live 10 September 2026:** Flow 1–10, draf kontrak, dan pengiriman
> undangan telah lulus pada `https://pengadaan.eproc.dev/spse/login` dengan sesi
> `QA_Reza`. Flow 11 berhenti aman pada discovery karena UI saat ini hanya
> menampilkan jadwal `Penandatanganan Kontrak`, tanpa kontrol tanda tangan aktif
> untuk PPK maupun Penyedia. Status manifest tetap
> `FLOW11_CONTRACT_INVITATION_SENT` sampai kontrol dan status terminal tersedia.

> **Definisi selesai Tahap 9:** draf kontrak yang tersimpan dan undangan yang
> terkirim belum berarti kontrak selesai. Rangkaian baru lengkap setelah PPK
> dan Penyedia menandatangani kontrak serta aplikasi menampilkan status final
> `SIGNED` atau `SELESAI`. Manifest kemudian harus berstatus
> `FLOW11_CONTRACT_SIGNED`.

## Pemetaan tahap, aktor, Flow, dan hasil

| Tahap | Nama pada jadwal paket | Aktor | Automation | Hasil yang wajib tervalidasi |
| --- | --- | --- | --- | --- |
| 1 | Pemberian Penjelasan | Penyedia, Pokja | Flow 5 | Pertanyaan dan jawaban tersimpan; lampiran dapat diunduh kedua aktor; status `FLOW5_EXPLANATION_COMPLETED` |
| 2 | Upload Dokumen Penawaran | Penyedia | Flow 6 | Kualifikasi, surat penawaran, teknis, harga, dan pengiriman akhir tervalidasi; status `FLOW6_SUBMISSION_COMPLETED` |
| 3 | Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga | Pokja | Gate awal Flow 7 | Empat bagian evaluasi persis—Kualifikasi, Administrasi, Teknis, dan Harga—tersimpan lulus; evidence `flow7EvaluationValidatedAt` |
| 4 | Pembuktian Kualifikasi | Pokja, Penyedia | Flow 7 | Undangan, konfirmasi VMS, 7/7 checklist pembuktian, dan kolom B `TERBUKTI` tervalidasi; status `FLOW7_QUALIFICATION_PROVEN` |
| 5 | Klarifikasi dan Negosiasi Teknis dan Harga | Pokja, Penyedia | Flow 8 | Harga negosiasi tersimpan dan terbaca kembali; status `FLOW8_NEGOTIATION_COMPLETED` |
| 6 | Penetapan Pemenang | Pokja | Flow 9 | Penyedia terpilih terbaca sebagai pemenang; status `FLOW9_WINNER_SET` |
| 7 | Pengumuman Pemenang | Pokja, Penyedia | Gate awal Flow 10 | Pengumuman terlihat pada state server dan dimulai setelah Penetapan Pemenang berakhir; evidence `flow10WinnerAnnouncementValidatedAt` |
| 8 | Surat Penunjukan Penyedia Barang/Jasa | PPK | Flow 10 | SPPBJ tersimpan, ID SPPBJ berasal dari respons/server, dan paket yang sama tervalidasi; status `FLOW10_SPPBJ_COMPLETED` |
| 9 | Penandatanganan Kontrak | PPK, Penyedia | Flow 11 | Draf dan undangan tersimpan, kedua aktor menandatangani, lalu status server `SIGNED/SELESAI` tervalidasi; status `FLOW11_CONTRACT_SIGNED` |

Tahap 3 dan 7 tidak membuat status perantara. Keduanya memakai evidence wajib
agar resume tidak dapat melewati evaluasi atau pengumuman hanya karena status
manifest sudah lebih maju.

## 1. Persiapan

Jalankan perintah berikut dari root repository:

```bash
npm ci
npx playwright install chromium
cp -n .env.example .env
```

Pastikan VPN dan `https://pengadaan.eproc.dev/spse/login` dapat diakses. Nilai
`ENV=SIT` memakai konfigurasi SIT di `packages/common-module/config/`. Jangan
menyimpan credential nyata ke source control.

Minimal, isi aktor berikut pada `.env`:

```dotenv
ENV=SIT

# Pokja: Tahap 1 serta Tahap 3-7
SPSE_POKJA_1_USERNAME=<email-pokja>
SPSE_POKJA_1_PASSWORD=<password-pokja>

# Penyedia: Tahap 1, 2, dan penandatanganan Tahap 9
SPSE_PROVIDER_USERNAME=<email-penyedia-yang-menerima-paket>
SPSE_PROVIDER_PASSWORD=<password-penyedia>

# PPK: Tahap 8 dan 9
SPSE_FLOW10_PPK_USERNAME=<email-ppk>
SPSE_FLOW10_PPK_PASSWORD=<password-ppk>
SPSE_FLOW10_PPK_ORGANIZATION=DINAS PERHUBUNGAN

# Bila override tidak diisi, automation memakai akun PPK Flow 1 dari
# SPSE_PLATFORM.USER.PPK pada konfigurasi environment aktif.

# Opsional: runner juga menerima path melalui --manifest
# SPSE_PACKAGE_MANIFEST=/absolute/path/package-manifest.json

# Flow 7 memakai sesi privat 30-39 dan default ke 30.
SPSE_FLOW7_SESSION_NUMBER=30
# Nama Penyedia default diambil dari acceptedByProvider manifest.
# SPSE_FLOW7_PROVIDER_QUERY=ANGSAE BARU
```

Gunakan akun Penyedia yang sama dengan Flow 4 dan akun PPK Flow 1 yang membuat
paket. Nilai `SPSE_FLOW10_PPK_ORGANIZATION` harus sama dengan organisasi yang
dipilih setelah login; ketidaksesuaian organisasi dapat menghasilkan halaman
“tidak diizinkan” walaupun credential benar.

Manifest awal harus dapat dibaca oleh validator dan setidaknya memuat identitas
dasar paket berikut:

```json
{
  "packageId": "<id-paket>",
  "packageName": "<nama-paket>",
  "packageType": "Non-Tender",
  "metodePemilihan": "Penunjukan Langsung",
  "satker": "<satuan-kerja>",
  "assignedRole": "<role-dari-manifest-flow-4>",
  "procurementPackageId": "<ULID-paket>",
  "status": "ACCEPTED_BY_PROVIDER"
}
```

Gunakan manifest asli hasil Flow 4. Cuplikan di atas hanya menjelaskan field
minimum dan bukan instruksi untuk membuat atau mengubah manifest manual.

## 2. Konfigurasi data dan waktu

Data bisnis berada di `spse/fixtures/data/flow5.data.js` sampai
`flow11.data.js`. Locator dan operasi UI berada di `spse/pom/`. Ubah fixture
untuk variasi pertanyaan, harga, nomor surat, alamat, atau isi kontrak; jangan
menaruh data bisnis dan selector langsung di spec.

Secara default automation:

1. membuka `/spse/nontender/{procurementPackageId}/jadwal`;
2. mencari tahap berdasarkan nama pada tabel pemetaan;
3. membaca waktu mulai dan selesai tahap paket;
4. memilih sesi privat 30–39 yang sama untuk Flow 7–11 (default 30); dan
5. menempatkan waktu sesi pada titik tengah rentang tahap.

Karena itu tanggal paket tidak perlu disalin ke fixture. Override berikut hanya
dipakai untuk diagnostik atau skenario QA yang memang membutuhkan waktu
tertentu:

```dotenv
# SPSE_FLOW5_EXPLANATION_TIME=26-08-2026 12:00
# SPSE_FLOW6_OFFER_TIME=27-08-2026 12:00
# SPSE_FLOW7_EVALUATION_TIME=28-08-2026 10:00
# SPSE_FLOW7_PROOF_TIME=28-08-2026 12:00
# SPSE_FLOW7_INVITATION_START=28-08-2026 12:00
# SPSE_FLOW7_INVITATION_END=28-08-2026 14:00
# SPSE_FLOW8_NEGOTIATION_TIME=29-08-2026 10:00
# SPSE_FLOW9_WINNER_TIME=30-08-2026 10:00
# SPSE_FLOW10_ANNOUNCEMENT_TIME=30-08-2026 12:00
# SPSE_FLOW10_SPPBJ_TIME=31-08-2026 10:00
# SPSE_FLOW11_CONTRACT_TIME=31-08-2026 12:00
# SPSE_FLOW11_INVITATION_START=31-08-2026 12:00
# SPSE_FLOW11_INVITATION_END=31-08-2026 14:00
# SPSE_FLOW11_INVITATION_LINK=https://pengadaan.eproc.dev/spse/nontender/<id>
```

Biarkan semua `*_TIME`, `*_START`, dan `*_END` kosong untuk penggunaan normal.
Pengumuman Pemenang wajib dimulai setelah Penetapan Pemenang selesai dan tidak
boleh beririsan. Coordinator memvalidasi aturan ini dari jadwal paket, termasuk
ketika override digunakan.

## 3. Menjalankan seluruh tahap secara berurutan

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --headed
```

Runner memakai browser SPSE, satu worker, dan `--retries=0`. Satu manifest tidak
boleh dijalankan oleh dua runner secara bersamaan. Setiap spec menerima path
manifest yang sama melalui `SPSE_PACKAGE_MANIFEST`, dan runner memvalidasi
status/evidence setelah setiap tahap.

Untuk Tahap 3–4, runner mengunci Sesi privat #30–39 secara atomik dan selalu
menjalankan preflight tepat sebelum membuka browser. Preflight memvalidasi
credential Pokja, HTTPS base URL, status dan identitas manifest, provider exact,
serta prerequisite evidence Evaluasi sebelum Tahap 4. Lock selalu dilepas pada
jalur sukses maupun error.

Jalankan preflight saja tanpa browser atau mutasi:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --from-stage 3 --to-stage 4 --session 30 --preflight
```

Periksa urutan tanpa membuka browser atau mengubah aplikasi:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --dry-run
```

Audit hasil tahap yang sudah selesai tanpa login, perubahan sesi, atau mutasi
ke aplikasi:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --from-stage 1 \
  --to-stage 8 \
  --verify-only
```

Gunakan `--verify-only` untuk manifest yang sudah berada pada tahap lanjut.
Mode ini memeriksa status minimum dan evidence persisten, antara lain counter
tanya/jawab dan unduhan, hash/upload penawaran, empat bagian evaluasi, hasil
pembuktian, total negosiasi, persetujuan Pokja, publikasi pemenang, serta
identitas SPPBJ. Mode ini tidak membuka browser dan tidak menulis manifest.

Tampilkan opsi runner:

```bash
npm run test:spse:stages1-9 -- --help
```

## 4. Menjalankan sebagian dan melanjutkan proses

Gunakan manifest yang sama dan pilih rentang tahap:

```bash
npm run test:spse:stages1-9 -- \
  --manifest /absolute/path/package-manifest.json \
  --from-stage 3 \
  --to-stage 7 \
  --headed
```

Aturan resume:

- validasi akhir runner menerima status yang tepat atau status lebih maju,
  tetapi replay spec live pada paket yang sudah maju tidak selalu aman;
- `--from-stage 4` atau lebih tinggi ditolak bila
  `flow7EvaluationValidatedAt` belum ada;
- `--from-stage 8` atau lebih tinggi juga ditolak bila
  `flow10WinnerAnnouncementValidatedAt` belum ada;
- undangan/konfirmasi Pembuktian, harga Negosiasi, Penetapan Pemenang, SPPBJ,
  draf kontrak, dan undangan kontrak memeriksa state tersimpan sebelum
  mengulangi mutasi; dan
- kegagalan tidak diperbaiki dengan menambah retry. Perbaiki penyebabnya, lalu
  jalankan kembali dari tahap paling awal yang belum tervalidasi dengan
  manifest yang sama.

Jika seluruh tahap pada rentang sudah selesai dan tujuannya hanya mengecek
ulang, gunakan `--verify-only`. Jangan memundurkan status manifest atau
memaksa replay live pada paket yang sudah mencapai SPPBJ/kontrak.

Contoh: bila Tahap 5 gagal setelah Tahap 4 berhasil, lanjutkan dengan
`--from-stage 5`. Bila status sudah maju tetapi evidence Evaluasi hilang,
jalankan kembali dari `--from-stage 3`; jangan menambahkan field evidence secara
manual. Evaluasi hanya mengirim perubahan bila checkbox/radio belum sesuai dan
kelulusannya selalu dibaca kembali dari URL peserta setelah reload.
Aktivasi Sesi Pelatihan tetap dijalankan pada setiap spec sebagai prasyarat dan
evidence jadwal dapat diperbarui bila waktu paket berubah.

## 5. Urutan langkah pada setiap tahap

### Tahap 1 — Pemberian Penjelasan / Flow 5

1. Login sebagai Penyedia dan aktifkan sesi pada tahap Pemberian Penjelasan.
2. Buka **Beranda → Non Tender** dan paket dari manifest.
3. Kirim pertanyaan sesuai fixture; sebagian pertanyaan dapat memakai lampiran.
4. Muat ulang dan pastikan isi, counter, serta unduhan lampiran tersimpan.
5. Login sebagai Pokja pada paket dan sesi yang sama.
6. Jawab seluruh pertanyaan, muat ulang, validasi counter, dan unduh lampiran.

### Tahap 2 — Upload Dokumen Penawaran / Flow 6

1. Login sebagai Penyedia dan aktifkan tahap Upload Dokumen Penawaran.
2. Pilih serta kirim data kualifikasi yang dikonfigurasi di fixture.
3. Isi Surat Penawaran dan masa berlakunya.
4. Unggah seluruh dokumen teknis yang diwajibkan UI.
5. Isi harga dan TKDN; harga total tidak boleh melebihi HPS.
6. Kirim dokumen akhir dan verifikasi status server serta bukti elektronik.

### Tahap 3 — Evaluasi / gate Flow 7

1. Login sebagai Pokja dan aktifkan tahap Evaluasi.
2. Buka peserta dari paket yang sama.
3. Nilai Kualifikasi, Administrasi, Teknis, dan Harga sebagai lulus.
4. Muat ulang URL peserta dan pastikan keempat state tetap tersimpan.
5. Simpan evidence jadwal dan evaluasi tanpa menaikkan status manifest.

### Tahap 4 — Pembuktian Kualifikasi / Flow 7

1. Aktifkan tahap Pembuktian Kualifikasi sebagai Pokja.
2. Kirim undangan pembuktian kepada Penyedia.
3. Buka verifikasi VMS/SIKaP dan cocokkan data kualifikasi.
4. Konfirmasi VMS dan pastikan label berubah menjadi `Terverifikasi`.
5. Buka tab **Pembuktian Kualifikasi**, centang seluruh persyaratan, dan simpan.
6. Muat ulang detail dan pastikan seluruh checkbox tetap dicentang.
7. Kembali ke overview dan pastikan kolom B bernilai `TERBUKTI`.

Automation membaca hasil akhir dari kolom **B/Pembuktian Kualifikasi** pada
tabel Hasil Evaluasi. Nilai fixture hanya menjadi ekspektasi; status manifest
tidak lagi diisi dari fixture tanpa bukti UI.

### Tahap 5 — Klarifikasi dan Negosiasi / Flow 8

1. Aktifkan tahap Klarifikasi dan Negosiasi sebagai Pokja.
2. Buka peserta dan halaman negosiasi.
3. Isi harga negosiasi dari fixture.
4. Simpan dan pastikan total hasil negosiasi terbaca kembali dari server.

Pada build staging yang telah diperiksa, halaman ini baru mengekspos grid harga
dan endpoint `submit_negosiasi`. Field klarifikasi teknis dan kontrol upload
**BAHN** belum tersedia. Automation mencatat `flow8CapabilityEvidence` dari
kontrol semantik yang benar-benar tampil dan tidak menebak endpoint/selector.

### Tahap 6 — Penetapan Pemenang / Flow 9

1. Aktifkan tahap Penetapan Pemenang sebagai Pokja.
2. Pastikan kontrol upload BAHP yang aktif tersedia sebelum mutasi.
3. Buka pemilihan pemenang pada row Penyedia exact dari manifest.
4. Simpan urutan pemenang dan validasi response endpoint form yang tepat.
5. Login menggunakan tiga akun Pokja unik dan simpan seluruh persetujuan.
6. Muat ulang lalu pastikan marker terminal, kolom P, dan tiga persetujuan
   tetap terlihat.

Provider wajib konsisten dengan `acceptedByProvider`, `flow7Provider`, dan
`flow8Provider`. Pada build staging yang diperiksa, kontrol upload **BAHP**
belum tersedia. Flow 9 sekarang berhenti sebelum penetapan dan menyimpan status
apa pun bila capability tersebut hilang; keadaan ini tidak boleh dilaporkan
sebagai PASS.

### Tahap 7 — Pengumuman Pemenang / gate Flow 10

1. Baca waktu Penetapan dan Pengumuman dari jadwal paket.
2. Pastikan Pengumuman dimulai setelah Penetapan selesai dan tidak beririsan.
3. Aktifkan sesi Pengumuman sebagai Pokja.
4. Validasi pemenang terpublikasi pada state server.
5. Simpan evidence tanpa menaikkan status manifest.

Provider pengumuman harus cocok exact dengan pemenang Flow 9. Evidence jadwal
dan publikasi hanya ditulis bila berubah dan memakai compare-and-set revision.

Validasi yang tersedia saat ini membuktikan publikasi pada halaman SPSE akun
Pokja. Notifikasi email/lonceng Penyedia dan portal publik belum diekspos oleh
surface automation ini, sehingga tidak boleh dilaporkan sebagai tervalidasi.

### Tahap 8 — SPPBJ / Flow 10

1. Login sebagai PPK pada organisasi yang dikonfigurasi.
2. Aktifkan tahap SPPBJ dan buka paket dari manifest.
3. Bentuk nomor SPPBJ dari nomor paket serta bulan/tahun jadwal dan pastikan
   tanggal form sama dengan tanggal tahap SPPBJ.
4. Isi serta simpan delapan field utama form SPPBJ.
5. Ambil ID SPPBJ dari respons/redirect, lalu validasi ulang pada daftar SPPBJ
   paket yang sama.
6. Buka detail kembali dan cocokkan seluruh field, bukan hanya nomor SPPBJ.
7. Naikkan status dengan compare-and-set hanya setelah seluruh state cocok.

Validasi yang tersedia saat ini membuktikan SPPBJ tersimpan pada daftar PPK.
Penerimaan/notifikasi SPPBJ pada akun Penyedia masih menjadi gap aplikasi atau
route discovery dan belum boleh dianggap lulus hanya dari status PPK.

### Tahap 9 — Penandatanganan Kontrak / Flow 11

1. Login sebagai PPK dan aktifkan tahap Penandatanganan Kontrak.
2. Isi serta simpan draf Surat Perjanjian.
3. Kirim undangan kontrak kepada Penyedia dan validasi state terkirim.
4. Automation melakukan discovery read-only pada akun PPK dan Penyedia untuk
   mencari kontrol semantik **Tanda Tangan**, **TTD**, atau **Privy**.
5. Bila kedua kontrol tersedia dan aktif, PPK menandatangani, kemudian Penyedia
   mereview dan menandatangani kontrak.
6. Buka ulang paket dan pastikan status server menampilkan `SIGNED` atau
   `SELESAI` sebelum menaikkan manifest ke `FLOW11_CONTRACT_SIGNED`.

## 6. Evidence manifest

| Tahap | Status/evidence utama |
| --- | --- |
| 1 | `FLOW5_EXPLANATION_COMPLETED`, counter pertanyaan/jawaban, bukti unduhan kedua aktor |
| 2 | `FLOW6_SUBMISSION_COMPLETED`, `flow6FinalSubmissionEvidence`, `flow6CompletedAt` |
| 3 | `flow7EvaluationSchedule`, `flow7EvaluationEvidence`, `flow7EvaluationValidatedAt` |
| 4 | `FLOW7_QUALIFICATION_PROVEN`, `flow7Invitation`, `flow7ProofChecklistEvidence`, `flow7ProofEvidence`, URL VMS/konfirmasi, `flow7ConfirmedAt` |
| 5 | `FLOW8_NEGOTIATION_COMPLETED`, `flow8Evidence`, total negosiasi, `flow8CompletedAt` |
| 6 | `FLOW9_WINNER_SET`, `flow9Evidence`, Penyedia/urutan pemenang, `flow9CompletedAt` |
| 7 | `flow10WinnerAnnouncementSchedule`, `flow10WinnerAnnouncementEvidence`, `flow10WinnerAnnouncementValidatedAt` |
| 8 | `FLOW10_SPPBJ_COMPLETED`, `flow10SppbjId`, `flow10SavedVerified`, `flow10Evidence` |
| 9 | `FLOW11_CONTRACT_DRAFT_SAVED` → `FLOW11_CONTRACT_INVITATION_SENT` → `FLOW11_CONTRACT_SIGNED`; `flow11PpkSigningEvidence`, `flow11ProviderSigningEvidence`, `flow11FinalStatusEvidence`, dan `flow11ContractSignedAt` |

Evidence jadwal menyimpan nomor sesi, nama/nomor tahap, rentang jadwal asli,
waktu turunan, waktu yang diterapkan, sumber waktu, URL jadwal, serta timestamp
validasi. Manifest adalah checkpoint audit, bukan pengganti validasi state
server.

## 7. Screenshot dan laporan

Aktifkan screenshot panduan bila diperlukan:

```dotenv
SPSE_GUIDE_CAPTURE=true
SPSE_GUIDE_DIR=/absolute/path/to/screenshots
```

Runner memberi label screenshot `stage-1` sampai `stage-9`. Hasil Playwright
dan trace tetap mengikuti konfigurasi reporter package. Screenshot hanya bukti
visual tambahan; status/evidence manifest dan state server tetap menjadi gate
kelulusan.

Report Markdown/JSON yang akan dimasukkan ke source control wajib diperiksa:

```bash
npm run check:spse:artifacts -- /absolute/path/report-folder
```

Pemeriksa menolak email, bearer token, cookie SPSE, authenticity token, dan
ULID mentah. Raw trace, screenshot, video, serta snapshot application state
tetap disimpan lokal dan diabaikan Git. Fixture kontrak DOM memberi peringatan
awal bila selector penting Flow 7 berubah, sementara matrix canary mencakup
baseline, sesi batas #39, rerun idempoten, provider mismatch, dan DOM negatif.

## 8. Guard dan batasan penandatanganan final

Pada build staging yang hanya menampilkan form draf dan undangan, kontrol
penandatanganan digital bisa belum tersedia untuk PPK atau Penyedia. Dalam
kondisi itu, guard Tahap 9:

- berhenti dengan error yang menyebut aktor, URL, label/status kontrol yang
  ditemukan;
- tidak mengklik fallback yang tidak jelas;
- tidak mengubah manifest menjadi `FLOW11_CONTRACT_SIGNED`; dan
- tidak melaporkan sembilan tahap selesai.

Kontrol yang tidak tersedia menghasilkan `ContractSigningUnavailableError`.
Redirect ke Privy/OTP yang belum kembali ke SPSE menghasilkan
`ExternalContractSigningRequiredError`. Kedua error tersebut mempertahankan
status manifest sebelumnya agar QA dapat melanjutkan dari checkpoint yang
benar setelah kemampuan lingkungan tersedia.

`FLOW11_CONTRACT_INVITATION_SENT` berarti **siap untuk penandatanganan**, bukan
kontrak selesai. Bila Privy meminta OTP, consent eksternal, atau callback yang
belum tersedia pada akun uji, selesaikan prasyarat lingkungan tersebut lebih
dahulu. Jangan memalsukan status manifest untuk melewati guard. Gunakan hanya
akun dan paket uji pada staging karena aksi penandatanganan merupakan aksi
final terhadap paket.

## 9. Validasi kode tanpa akses aplikasi

```bash
npm run test:spse:unit
npm run lint:spse:check
npm run test:spse:stages1-9 -- --dry-run
```

Unit test dan dry-run memvalidasi registry, urutan, gate resume, serta command
runner. Keduanya tidak membuktikan bahwa UI staging dan akun uji sedang siap;
validasi end-to-end tetap membutuhkan VPN, jadwal paket, dan hak akses aktor.
