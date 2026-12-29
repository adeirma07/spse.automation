# Release Notes — Hardening Automation SPSE Flow 1–11

Dokumen ini merangkum perubahan pada branch
`codex/spse-flow1-11-hardening`. Branch ini memisahkan source automation,
test, panduan, dan QA report yang sudah disanitasi dari state runtime hasil
pengujian staging.

## Status validasi

| Area | Status | Dasar keputusan |
| --- | --- | --- |
| Flow 1–6 | Stabil live | Satu paket nyata berhasil melewati pembuatan, persetujuan UKPBJ/Pokja, penerimaan Penyedia, pemberian penjelasan, serta pengiriman penawaran. |
| Flow 7 | Stabil live | Evaluasi empat bagian dan Pembuktian Kualifikasi berhasil, persisten setelah reload, serta lulus rerun idempoten. |
| Flow 8 | Blocked aplikasi | Halaman staging menyediakan grid harga, tetapi tidak menyediakan input Klarifikasi Teknis dan upload BAHN. Guard berhenti sebelum harga atau manifest berubah. |
| Flow 9 | Siap kode, belum live | Integritas provider, BAHP, pemenang, tiga approval unik, idempotensi, dan compare-and-set sudah dicakup test. Membutuhkan paket sah dari Flow 8. |
| Flow 10 | Siap kode, belum live | Kronologi Pengumuman dan SPPBJ, identitas, full readback, idempotensi, serta compare-and-set sudah dicakup test. Membutuhkan paket sah dari Flow 9. |
| Flow 11 | Siap kode, belum live | Sesi 30–39, draf/undangan, tanda tangan kedua aktor, dan status terminal memiliki guard. Membutuhkan paket sah dari Flow 10. |

Istilah **siap kode** berarti lint, unit test, discovery spec, serta guard lokal
lulus. Istilah tersebut tidak menggantikan bukti live E2E pada SPSE staging.

## Perubahan utama

- Login Kepala UKPBJ memakai organisasi default `KOTA CIREBON`.
- Flow stateful menggunakan sesi privat 30–39 dan lock atomik untuk mencegah
  dua invocation mengubah sesi yang sama.
- Nama paket kembali menggunakan nomor berurutan dan preflight/dry-run tidak
  menaikkan counter.
- Jadwal memakai anchor kalender `Asia/Jakarta`: Evaluasi pada hari eksekusi,
  dua tahap sebelumnya berada pada H-2/H-1, dan tahap berikutnya berurutan.
- Pembukaan, Evaluasi, Pembuktian, Klarifikasi/Negosiasi, dan Penetapan dapat
  memakai tanggal/waktu yang sama. Pengumuman wajib dimulai setelah Penetapan
  selesai.
- Semua pencarian paket/provider memakai identitas exact dan evidence server,
  bukan kecocokan parsial atau fixture sebagai bukti akhir.
- Transisi manifest memakai revision compare-and-set; rerun semantik yang sama
  tidak menambah revision/history palsu.
- Runner Flow 1–6 menyediakan preflight, resume berbasis status, session lock,
  dan report per flow.
- Runner sembilan tahap memetakan Flow 5–11, meneruskan sesi yang sama,
  menyediakan preflight/dry-run/verify-only, dan memblokir lompatan evidence.
- Flow 6 mencakup validasi batas HPS serta skenario penawaran 80% sampai 10%
  dari HPS.
- Flow 7 memvalidasi empat bagian evaluasi, pesan undangan, VMS, 7/7 checklist,
  dan status `TERBUKTI`.
- Flow 8 memerlukan capability Klarifikasi Teknis dan BAHN sebelum menyimpan
  harga atau menandai negosiasi selesai.
- Flow 9 memerlukan upload BAHP, marker pemenang, dan tepat tiga persetujuan
  Pokja unik.
- Flow 10 menurunkan nomor/tanggal SPPBJ dari paket dan jadwal, kemudian
  mencocokkan delapan field terhadap state server.
- Flow 11 baru selesai setelah tanda tangan PPK dan Penyedia serta status
  server `SIGNED` atau `SELESAI`.

## Paket checkpoint untuk pemeriksaan manual

Paket `[074]` pada Sesi #32 berhenti tepat pada status
`FLOW7_QUALIFICATION_PROVEN` dan belum memiliki evidence Flow 8. Paket ini dapat
digunakan untuk memeriksa secara manual apakah input Klarifikasi Teknis dan
upload BAHN sudah muncul pada staging. Manifest runtime dan ID teknis paket
tetap lokal dan tidak dimasukkan ke Git.

Jangan menyimpan harga/finalisasi ketika tujuan pemeriksaan hanya memastikan
capability UI. Bila capability sudah tersedia, jalankan Flow 8 menggunakan
runner dan manifest asli agar evidence serta revision tetap konsisten.

## Batas isi commit

Yang boleh masuk Git:

- source runner, fixture, page object, utility, dan spec;
- unit/regression test serta fixture HTML sintetis;
- README, panduan, release notes, dan `.env.example` tanpa credential;
- QA report Markdown/JSON yang sudah lolos pemeriksaan artifact.

Yang tetap lokal:

- `.env` dan credential;
- `spse/runtime/` termasuk manifest paket nyata;
- screenshot, video, trace, HTML report, test result mentah, cookie, token, dan
  application state;
- script/spec diagnostik sementara yang belum menjadi bagian suite reguler.

## Validasi sebelum push

Jalankan dari root repository:

```bash
npm run lint:spse:check
npm run test:spse:unit
npm run test:spse:stages1-9 -- --dry-run
npm run check:spse:artifacts -- outputs/qa-runs/<folder-report>
git diff --cached --check
```

Push branch tidak berarti Flow 8–11 sudah lulus live. Merge ke branch utama
sebaiknya menunggu review perubahan dan keputusan BA/aplikasi mengenai kontrol
Klarifikasi Teknis, upload BAHN, serta upload BAHP.
