# Prayogi1997: Html to Video Motion dan Image to Vector

Panduan untuk Claude yang melanjutkan proyek ini. Cara pakai aplikasi ada di `README.md`, daftar pekerjaan dan aturannya di `ROADMAP.md`.

## Pemilik proyek

- Berbahasa Indonesia dan bukan programmer. Jawab dalam bahasa Indonesia yang sederhana, dan jelaskan hasil, bukan detail kode.
- Memakai Windows 11 dengan RAM 6 GB, dan tablet Android. Tidak punya iPhone atau iPad.
- Hasil video dan vektor diunggah ke Shutterstock dan Adobe Stock. Aplikasi dipakai sendiri dan oleh temannya.
- Shutterstock tidak menerima konten buatan AI. Adobe Stock menerimanya dengan label.

## Status

- Tahap 1 sampai 6 selesai, 112 tes lulus (26 Desember 2026). Berikutnya Tahap 7, yang belum direncanakan.
- ZIP di folder `release/` dibuat 26 Desember 2026, setelah Tahap 6. Pemilik sendiri yang mengunggah ZIP website ke Cloudflare.
- Belum diuji: render latar belakang dan font di tablet Android sungguhan, serta iPhone.

## Aturan kerja

- Ikuti aturan di `ROADMAP.md`: satu tahap, rencana dulu, lalu tunggu persetujuan.
- Tanya dulu sebelum push atau deploy. Repo GitHub-nya publik, jadi jangan memasukkan data pribadi atau kunci.
- Folder `video/` tidak boleh di-commit.
- Port 5173 dipakai pemilik untuk membuka aplikasi. Jangan matikan server yang bukan Anda jalankan.
- Semua proses tetap di perangkat pengguna, tanpa upload.

## Dua versi dari satu kode

| | Komputer | Website (HP dan tablet) |
|---|---|---|
| Build | `npm run build` | `vite build --mode web` (`IS_WEBSITE`) |
| Render | `server/` dengan Chrome dan FFmpeg | `src/mobile/` dengan WebCodecs |
| MOV berwarna | ProRes | H.264 |

Keduanya, dan preview, memakai `src/lib/previewRuntime.js` untuk mengatur waktu animasi. Perubahan di sana harus dites di semuanya.

## Hal yang mudah salah

- **Teks tampilan** lewat `t('...')`. Tambahkan terjemahannya di `src/lib/indonesian.ts`. Label pilihan lewat `tr()`, yang tidak dicek TypeScript.
- **`captureFrame.js`** punya jalan cepat kalau halaman hanya berisi satu canvas atau SVG dan hanya satu style sheet. Menambah style sheet ke halaman preview membuat render jauh lebih lambat.
- **Edit cepat** membaca kode dengan `src/lib/codeFields.ts`. Kalau ragu, sesuatu lebih baik tidak ditampilkan daripada salah diubah. Kecepatan disimpan sebagai komentar `KECEPATAN` di kode, dan dijalankan di `previewRuntime.js`.
- **Font** harus ikut ditanam ke gambar SVG, karena gambar tidak bisa memakai font halaman di sekitarnya.
- **Render website tidak boleh menunggu `requestAnimationFrame`** atau membuat PNG di halaman utama, karena keduanya berhenti atau melambat saat tab tersembunyi. Pakai pesan dan worker.
- **Playwright tidak bisa menyembunyikan tab sungguhan.** Untuk mengujinya, buka Chrome dengan `--remote-debugging-port` lalu minimalkan jendelanya lewat CDP.
- **Emulasi HP di Playwright** dengan `deviceScaleFactor` selain 1 memberi ukuran salah pada iframe terisolasi. Perangkat asli tidak begitu.
- **MOV transparan** berisi PNG dengan alpha di kedua versi, bukan ProRes 4444. Shutterstock memintanya begitu.
- **Edit vektor** menyimpan nomor bentuk. Kalau hasil tracing berubah, `isSameTrace` memutuskan apakah nomornya masih berlaku.
- **Server tes** di 5199 memuat `server/` hanya saat mulai. Mulai ulang setelah mengubah kode di sana.
- **Vektor:** cek perubahan pada gambar yang rumit dan pada JPG yang berisik. Perbaikan untuk yang satu mudah merusak yang lain.

## Tes

- `npx playwright test` menjalankan semuanya dalam bahasa Inggris, di port 5199 (komputer) dan 5200 (website). Satu suite: `npx playwright test website`.
- Jangan jalankan `render` dan `upload` bersamaan: keduanya merender lewat antrean yang sama dan memorinya tidak cukup. Suite ringan boleh berdampingan dengan server yang sama, tetapi dua build ke folder yang sama akan gagal.
- Kalau tampilan berubah, perbarui README, `public/tutorial/index.html`, gambarnya (`node scripts/tutorial-pictures.js`, nomornya ikut dibuat), dan `portable/Baca Dulu.txt`.
