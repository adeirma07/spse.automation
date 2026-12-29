# Runner F11–F14 dengan sesi PPK bersama

Runner ini melanjutkan satu manifest setelah SPPBJ (F10). Tidak membuat paket
baru. Modul dan fixture tiap flow tetap terpisah dan masih bisa dijalankan sendiri.

Jalankan command berikut dari root repository:

```sh
ENV=SIT SPSE_UI_MODE=new \
SPSE_BASE_URL=https://pengadaan.eproc.dev/spse/ \
SPSE_TRAINING_SESSION_ID=QA_Reza \
SPSE_PACKAGE_MANIFEST=/absolute/path/to/package.json \
npm run test:econtract:combined --workspace=packages/web-automation -- --headed
```

Command memakai runner tahap 9, termasuk lock sesi dan validasi manifest.
Runner seluruh sembilan tahap juga mendukung `SPSE_ECONTRACT_COMBINED=true`;
tanpa flag tersebut, perilaku test mandiri lama tetap berlaku.

Urutan: draf kontrak → undangan → SSKK/cara pembayaran → SPP → pembayaran
→ pemeriksaan/tanda tangan. Login PPK pertama dipakai kembali selama sesi masih
valid. Penyedia menggunakan browser context terpisah pada langkah tanda tangan.
Jika sesi kedaluwarsa, login normal tetap berlaku.

Setiap langkah menyimpan bukti ke manifest dan screenshot full page ke report.
Rerun memakai manifest yang sama: langkah dengan data tersimpan identik tidak
diulang; data berbeda ditolak agar tidak menimpa pekerjaan pengguna. File test
mandiri tetap memakai konteks terisolasi seperti sebelumnya.

Prasyarat aplikasi tetap berlaku. Jika form SSKK/SPP/pembayaran belum tersedia
karena membutuhkan status kontrak tertentu, runner berhenti pada langkah itu;
tidak mengubah status secara manual atau menyatakan SIGNED tanpa bukti server.
Ketiadaan tombol tanda tangan juga dilaporkan sebagai kegagalan nyata, bukan pass.
