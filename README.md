# Prayogi1997

Dua aplikasi dalam satu menu utama. Semua proses berjalan di perangkat Anda sendiri, baik komputer maupun HP.

- **Html to Video Motion**: ubah animasi HTML atau kode `draw(...)` menjadi video MP4 atau MOV.
- **Image to Vector**: ubah gambar PNG atau JPG menjadi vektor EPS dan SVG, banyak sekaligus.

Ikon rumah di kiri atas kembali ke menu utama.

## Yang dibutuhkan

- Windows 10 atau 11
- [Node.js](https://nodejs.org) versi 22.12 atau lebih baru
- Google Chrome atau Microsoft Edge
- Internet, hanya saat pertama kali dibuka

## Cara membuka

Klik dua kali **Mulai Aplikasi.bat**. Browser akan terbuka sendiri di `http://localhost:5173`. Biarkan jendela hitamnya terbuka selama aplikasi dipakai, dan tutup kalau sudah selesai.

## Membagikan ke orang lain

Penerima tidak perlu memasang Node.js. Jalankan perintah ini:

```
npm run portable
```

Hasilnya satu file ZIP di folder `release`, lengkap dengan **Tutorial** bergambar di dalamnya. `release/Tutorial.html` adalah salinan untuk dikirim terpisah. Penerima mengekstraknya, lalu klik dua kali **Mulai Aplikasi**. Yang dibutuhkan hanya Windows 10 atau 11 (64-bit) dan Chrome atau Edge, tanpa internet.

## Memakai di HP dan tablet

Kedua aplikasi bisa dibuka di browser HP dan tablet sebagai website. Gambar dan video diproses di perangkat itu sendiri, tidak dikirim ke mana pun.

```
npm run website
```

Unggah **release/Website Prayogi1997.zip** ke hosting statis, misalnya Cloudflare Pages.

Yang berbeda dari versi komputer:

- Biarkan halamannya terbuka dan layar menyala selama video dirender. Kalau pindah ke aplikasi lain, render berhenti sementara dan lanjut saat Anda kembali.
- Template dibuka sebagai MP4 berlatar hijau. Warnanya bisa diganti di **Background**. Pilih **Transparent** untuk MOV transparan, yang lebih lama dibuat dan filenya besar.
- MOV berlatar warna memakai H.264, bukan ProRes.
- Huruf bawaan Windows, misalnya Segoe UI, diganti huruf bawaan HP.
- 4K hanya bisa di perangkat yang mendukungnya.
- Animasi SVG dengan `<animate>` hanya bisa dirender di komputer.
- Di layar sentuh, gambar untuk vektor diproses pada ukuran lebih kecil supaya memorinya cukup, jadi detail halus bisa sedikit berkurang.

Sudah dicoba di Android. Di iPhone dan iPad belum.

## Cara membuat video

1. Klik **Paste** untuk menempel kode. Animasinya langsung tampil di sebelah kiri.
2. Atur durasi, rasio, resolusi, dan format di **Video output**.
3. Periksa animasi dengan tombol play atau geser garis merah di timeline.
4. Klik **Render video** dan tunggu sampai muncul "Your video is ready".
5. Klik **Download**.

Preview berulang terus. Klik ikon **Loop** di timeline untuk mematikannya.

## Merender banyak video sekaligus

- Selama satu video dirender, tombolnya berubah menjadi **Add to queue**. Klik untuk menambahkan video berikutnya ke antrean.
- Untuk video yang sudah disimpan, buka **Templates**, centang yang diinginkan di **Saved by you**, lalu klik **Render selected**. Setiap video memakai pengaturannya sendiri, dan namanya menjadi nama file.

Video dirender bergantian. Kalau satu gagal, yang lain tetap lanjut. Setiap video punya tombol **Download** sendiri di daftar antrean.

Unduh semua video sebelum menutup aplikasi, karena daftarnya ikut terhapus. Tanda silang menghapus video dari daftar dan membebaskan ruang disk.

## Cara membuat vektor

1. Buka **Image to Vector**, lalu pilih atau seret gambar ke halaman. Bisa banyak sekaligus.
2. Geser garis merah untuk membandingkan vektor dengan gambar asli. **Show outlines** menampilkan garis vektornya, dan **200%** atau **400%** memperbesar (seret untuk menggeser).
3. Atur hasilnya di kanan. Perubahan langsung berlaku untuk semua gambar.
4. Klik **EPS** atau **SVG** untuk satu gambar, atau **Download all (ZIP)** untuk semuanya.

| Pengaturan | Gunanya |
|---|---|
| Color mode | Penuh warna, atau siluet satu warna |
| Most colors to use | Batas jumlah warna. Lebih sedikit berarti bentuk lebih sederhana |
| Gradients | Smooth membuat gradasi dan bayangan halus, Flat colors memecahnya menjadi warna rata. Pada gambar yang sangat buram, bayangan halus dilewati |
| Detail | High menyimpan bagian kecil, Low membuangnya |
| Background | Remove outside hanya menghapus latar luar. Remove all juga menghapusnya di dalam bingkai, huruf, dan lubang |
| Artboard | Bentuk halaman. Ukurannya selalu 16 megapiksel |

Paling cocok untuk logo, ikon, dan ilustrasi berwarna rata. Gradasi lurus dan melingkar (lingkaran atau elips) dikenali dan tetap halus. Foto menjadi pita-pita warna. Shutterstock hanya menerima EPS, sedangkan Adobe Stock menerima EPS dan SVG.

Gambar hilang dari daftar kalau halaman dimuat ulang, jadi unduh dulu hasilnya.

## Template dan video tersimpan

Klik **Templates** di atas kotak kode untuk memilih contoh siap pakai. Semuanya berlatar transparan dan dirender menjadi MOV, jadi bisa ditaruh di atas video lain. Kalau kode lama ikut terganti, klik **Undo**.

Untuk menyimpan kode sendiri, buka **Templates**, isi namanya di bagian **Saved by you**, lalu klik **Save**. Durasi, rasio, dan pengaturan lain ikut tersimpan. Menyimpan dengan nama yang sama akan mengganti yang lama.

Simpanan ini ada di browser yang Anda pakai. Menghapus data browser juga menghapusnya, jadi simpan kode yang penting sebagai file.

## Kode yang bisa dipakai

**Halaman HTML**, dengan CSS di dalam `<style>` dan JavaScript di dalam `<script>`. Buat desainnya untuk ukuran 1920 × 1080, atau 1080 × 1920 untuk 9:16. Ukuran ini juga berlaku untuk 4K.

**Fungsi `draw`**, yang menggambar satu frame setiap kali dipanggil:

```js
function draw(svg, width, height, frame, progress) {
  // progress berjalan dari 0 sampai hampir 1
  svg.innerHTML = `<circle cx="${progress * width}" cy="${height / 2}" r="80" fill="tomato" />`
}
```

**Fungsi `draw` untuk Canvas**, dengan `time` dalam detik:

```js
function draw(ctx, time, w, h) {
  ctx.fillStyle = 'tomato'
  ctx.fillRect(time * 100, h / 2, 80, 80)
}
```

Kanvas dibuat otomatis dan dibersihkan sebelum setiap frame.

Kalau kodenya punya durasi sendiri, misalnya `DURATION = 10`, pilih durasi yang sama di aplikasi.

## Memilih format

| Kebutuhan | Pilihan |
|---|---|
| Media sosial dan video biasa | MP4, 1080p |
| Greenscreen | MP4, dengan latar hijau di dalam kode |
| Kualitas tertinggi untuk microstock | MOV (ProRes 422 HQ), ukuran filenya besar |
| Latar transparan | Transparent, otomatis menjadi MOV (PNG dengan alpha) |

**Film grain** menambah bintik sangat halus supaya gradasi warna tidak terlihat bergaris. Mulai dari **Light**. Ukuran file MP4 menjadi jauh lebih besar, dan efeknya hanya terlihat di video hasil render. Video transparan tidak memakainya.

Shutterstock dan Adobe Stock meminta durasi 5 sampai 60 detik.

4K memakan waktu beberapa kali lebih lama dan butuh lebih banyak memori.

## Kalau ada masalah

| Masalah | Solusi |
|---|---|
| "This computer ran out of memory" | Tutup program lain, atau pilih 1080p |
| "Your code stopped responding" | Ada perulangan tanpa akhir di kode |
| "The render service is not running" | Buka lagi **Mulai Aplikasi.bat** |
| `npm` diblokir di PowerShell | Pakai **Mulai Aplikasi.bat**, atau ketik `npm.cmd` |

Yang belum didukung: suara, serta video dan GIF di dalam HTML.

## Untuk pengembang

```
npm run dev       jalankan dengan pembaruan langsung
npm test          jalankan semua tes di Chrome
npm run portable  buat ZIP untuk dibagikan
npm run website   buat website untuk HP dan tablet
npm run build     periksa tipe dan buat versi siap pakai
```

- `contoh/` berisi kode template. Daftarnya ada di `src/lib/templates.ts`.
- `tutorial/` berisi tutorial untuk pengguna versi portable.
- `src/lib/previewRuntime.js` mengendalikan waktu di dalam animasi, baik saat preview maupun render.
- `src/vector/` berisi Image to Vector: `flatten.ts` membersihkan warna, `gradient.ts` mengenali gradasi, `trace.ts` dan `fitCurve.ts` membuat bentuk, `exportVector.ts` menulis SVG dan EPS.
- `src/mobile/` merender video di browser untuk website, tanpa server. `src/lib/website.ts` menandai versi website.
- `server/standalone.ts` adalah server versi portable, tanpa Vite.
- `server/renderVideo.ts` memotret setiap frame dengan Chrome dan menyusunnya dengan FFmpeg.
