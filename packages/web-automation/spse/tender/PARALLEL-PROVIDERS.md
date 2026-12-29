# Tender QA: batch paralel penyedia

Varian paralel terpisah dari runner Tender stabil. Jalankan melalui:

```sh
npm run test:tender:parallel --workspace=@automation/web -- --preflight
npm run test:tender:parallel --workspace=@automation/web -- --resume
```

Runner menolak target selain `https://pengadaan.eproc.dev`, mensyaratkan tepat tiga akun penyedia berbeda, dan mempertahankan awalan nama paket `[QA][REZA]`. Manifest default memakai akhiran `.parallel.json`; manifest stabil tidak ditimpa. Lokasi manifest paralel dapat diatur melalui `SPSE_TENDER_PARALLEL_MANIFEST`. Runner mengambil lock manifest paralel dan manifest stabil agar kedua flow tidak berjalan bersamaan.

Ketika mencapai `qualificationSubmission1`, runner mengirim kualifikasi tiga akun bersamaan. Ketika mencapai `offer1`, runner memasukkan penawaran tiga akun bersamaan. Tahap lain tetap memakai spec dan urutan Tender yang stabil. Setiap worker memiliki browser context sendiri; coordinator mencatat satu marker batch sebelum mutasi, memeriksa status server sesudah reload, dan baru memajukan ketiga checkpoint setelah semuanya terverifikasi.

Jika batch berhenti setelah sebagian penyedia selesai, jalankan kembali `--resume`. Runner memeriksa status server masing-masing penyedia sebelum mengirim lagi, sehingga kiriman yang sudah tercatat akan direkonsiliasi alih-alih diduplikasi. Jangan jalankan runner paralel bersama runner Tender reguler untuk akun atau sesi QA yang sama.

Waktu training clock QA diselaraskan sekali sebelum batch. Worker penawaran memakai adapter khusus batch yang menggunakan hasil alignment coordinator tanpa menyetel ulang clock bersama dari tiap akun.
