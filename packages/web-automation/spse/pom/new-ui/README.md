# SPSE New UI page objects

Folder ini hanya berisi adapter untuk UI React/New UI. POM pada `../paket` tetap
menjadi implementasi legacy dan merupakan mode default.

- `SPSE_UI_MODE=legacy` (atau tanpa env): memakai seluruh POM legacy.
- `SPSE_UI_MODE=new`: fixture memilih adapter di folder ini.

Jangan menambahkan fallback selector New UI ke POM legacy. Shared business helper
boleh diwarisi, tetapi locator dan transisi halaman yang berbeda harus dioverride di sini.

Flow UKPBJ/Pokja saat ini memang berpindah dari shell New UI ke beberapa form legacy.
Kompatibilitas pada POM transisi tersebut wajib dilindungi `usesNewSpseUi()` agar mode
legacy tidak menjalankan mutation, fallback, atau navigasi New UI.
