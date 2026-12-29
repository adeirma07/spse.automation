# Pemeriksaan calon pengganti dari akun penyedia 4

Pemeriksaan 29 Oktober 2026 pada `pengadaan.eproc.dev`, akun
`akunpengadaan4@mailnesia.com`. Target Tender:
`01M61PK8V7EYPTN1NX27D6100P`.

Belum ditemukan perusahaan akun 4 yang terbukti cocok dengan syarat paket.
Syarat paket yang diverifikasi: kualifikasi usaha **Kecil** pada modal
pendaftaran dan **SBU BG002** pada bukti persiapan manifest aktif.

| Perusahaan | Kualifikasi pada preview | Klasifikasi SBU pada preview | Kecocokan yang terbukti |
| --- | --- | --- | --- |
| BANJIR MAS JAYA | Non Kecil | AL002, AL004, AT002, AT004, AT007, AL003 | Tidak; BG002 tidak tercantum |
| SINAR NUANSA INDAH | Non Kecil | AL001, AL002, AL003, AL004, AR002 | Tidak; BG002 tidak tercantum |

Keduanya berhasil login dan membuka pendaftaran paket target. Tombol
pendaftaran aktif. Batas pendaftaran yang ditampilkan 5 November 2026 pukul
16:00 WIB; jam simulasi QA_Reza saat inspeksi 2 November 2026 sekitar 18:24 WIB.
Ketersediaan pendaftaran tidak membuktikan kecocokan kualifikasi.

Data SBU berasal dari preview kualifikasi paket Non Tender lain pada mode
Realtime, setelah kelas QA_Reza tidak menyediakan riwayat paket kedua
perusahaan. Ini bukan sinkronisasi SIKAP terbaru. Jika data perusahaan telah
diperbarui, kecocokannya perlu diverifikasi ulang sebelum menentukan pengganti.

Dua audit browser baca-saja lulus; kelulusan audit berarti data berhasil
dibaca, bukan perusahaan dinyatakan lulus evaluasi Tender. Tidak ada pendaftaran,
pengiriman kualifikasi, penawaran, atau perubahan manifest aktif. Privy akun 4
belum diuji, sehingga penggantian akun belum membuktikan error TTE akan hilang.

Bukti:

- [Ringkasan pemeriksaan](../../outputs/tender-e2e/provider4-assessment.json).
- [Hasil dua audit browser](../../outputs/tender-e2e/provider4-readonly-results.json).
- [SBU BANJIR MAS JAYA](../../outputs/tender-e2e/provider4-banjir-sbu.png).
- [SBU SINAR NUANSA INDAH](../../outputs/tender-e2e/provider4-sinar-sbu.png).

Jika pengganti yang memenuhi syarat ditemukan, jalankan pendaftaran, pengiriman
kualifikasi, serta penawaran dan TTE untuk identitas baru. Bukti ANGSAE BARU
tetap disimpan sebagai gagal/belum terkirim; kredensial dan identitas pada
checkpoint lama tidak boleh ditimpa. Dua penawaran yang sudah SUBMITTED
diverifikasi ulang tanpa pengiriman ulang. Jumlah peserta terdaftar dapat
menjadi empat, dengan target tiga penawaran valid; evaluasi tidak boleh
meluluskan penawaran yang tidak dikirim.
