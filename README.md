# Prayogi1997

Dua aplikasi dan satu halaman paket upload dalam satu menu utama. Semua proses berjalan di perangkat Anda sendiri, baik komputer maupun HP.

- **Html to Video Motion**: ubah animasi HTML atau kode `draw(...)` menjadi video MP4 atau MOV.
- **Image to Vector**: ubah gambar PNG atau JPG menjadi vektor EPS dan SVG, banyak sekaligus. Hasilnya juga bisa diunduh sebagai PNG dan JPG.
- **Paket Upload**: beri judul dan keyword pada hasilnya, lalu unduh satu ZIP untuk situs stok.

Pengguna baru bisa mulai dari tombol **Tutorial** di menu utama: semua fitur dijelaskan dengan gambar.

Ikon rumah di kiri atas kembali ke menu utama. Tombol **ID** dan **EN** mengganti bahasa, dan pilihannya diingat.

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

- Biarkan halamannya terbuka selama video dirender. Di Chrome komputer Anda boleh memakai tab lain. Di HP biarkan layarnya menyala: kalau Anda membuka aplikasi lain, sistem bisa menghentikan render sementara, lalu lanjut saat Anda kembali.
- Template memakai latar dan format yang terakhir Anda pilih. Kalau belum pernah memilih warna, latarnya hijau (green screen). Pilih **Transparan** untuk MOV transparan, yang lebih lama dibuat dan filenya besar.
- MOV berlatar warna memakai H.264, bukan ProRes.
- Font Windows, misalnya Segoe UI, diganti font tanam yang mirip. Lihat bagian **Font**.
- 4K hanya bisa di perangkat yang mendukungnya.
- Animasi SVG dengan `<animate>` hanya bisa dirender di komputer.
- Di layar sentuh, gambar untuk vektor diproses pada ukuran lebih kecil supaya memorinya cukup, jadi detail halus bisa sedikit berkurang.

Sudah dicoba di Android. Di iPhone dan iPad belum.

## Cara membuat video

1. Klik **Tempel** (ikon papan klip) untuk menempel kode. Animasinya langsung tampil di sebelah kiri.
2. Atur durasi, rasio, resolusi, dan format di **Hasil video**.
3. Periksa animasi dengan tombol play atau geser garis merah di timeline.
4. Klik **Render video** dan tunggu sampai muncul "Video Anda sudah siap".
5. Klik **Unduh**.

Preview berulang terus. Klik ikon **Loop** di timeline untuk mematikannya.

## Merender banyak video sekaligus

- Selama satu video dirender, tombolnya berubah menjadi **Tambah ke antrean**. Klik untuk menambahkan video berikutnya ke antrean.
- Untuk video yang sudah disimpan, buka **Template**, centang yang diinginkan di **Simpanan Anda**, lalu klik **Render yang dipilih**. Setiap video memakai pengaturannya sendiri, dan namanya menjadi nama file.

Video dirender bergantian. Kalau satu gagal, yang lain tetap lanjut. Setiap video punya tombol **Unduh** sendiri di daftar antrean.

Unduh semua video sebelum menutup aplikasi, karena daftarnya ikut terhapus. Tanda silang menghapus video dari daftar dan membebaskan ruang disk.

## Cara membuat vektor

1. Buka **Image to Vector**, lalu pilih atau seret gambar ke halaman. Bisa banyak sekaligus.
2. Geser garis merah untuk membandingkan vektor dengan gambar asli. **Tampilkan garis** menampilkan garis vektornya, dan **200%** atau **400%** memperbesar (seret untuk menggeser).
3. Atur hasilnya di kanan. Perubahan langsung berlaku untuk semua gambar.
4. Klik **EPS**, **SVG**, **PNG**, atau **JPG** untuk satu gambar, atau **Unduh semua (ZIP)** untuk semuanya. Centang **Sertakan PNG dan JPG** kalau ZIP-nya juga perlu berisi gambar biasa.

PNG dan JPG berukuran 16 megapiksel. PNG bisa transparan kalau latarnya dihapus, sedangkan di JPG bagian itu menjadi putih.

| Pengaturan | Gunanya |
|---|---|
| Mode warna | Penuh warna, atau siluet satu warna |
| Batas jumlah warna | Batas jumlah warna. Lebih sedikit berarti bentuk lebih sederhana |
| Gradasi | Halus membuat gradasi dan bayangan halus, Warna rata memecahnya menjadi warna rata. Pada gambar yang sangat buram, bayangan halus dilewati |
| Detail | Tinggi menyimpan bagian kecil, Rendah membuangnya |
| Latar | Hapus luar hanya menghapus latar luar. Hapus semua juga menghapusnya di dalam bingkai, huruf, dan lubang |
| Artboard | Bentuk halaman. Ukurannya selalu 16 megapiksel |

Paling cocok untuk logo, ikon, dan ilustrasi berwarna rata. Gradasi lurus dan melingkar (lingkaran atau elips) dikenali dan tetap halus. Foto menjadi pita-pita warna. Shutterstock hanya menerima EPS, sedangkan Adobe Stock menerima EPS dan SVG.

Gambar hilang dari daftar kalau halaman dimuat ulang, jadi unduh dulu hasilnya.

### Mengedit hasil vektor

Buka tab **Edit gambar** di samping **Hasil vektor**.

- Klik bentuk di gambar untuk memilihnya, lalu **Hapus bentuk**. Tahan Shift untuk memilih beberapa. Di layar sentuh, ketuk satu per satu.
- Klik kotak warna untuk menggantinya. Centang dua warna atau lebih, lalu **Gabungkan warna** untuk menjadikannya warna yang paling luas.
- **Brand kit** mengganti semua warna sekaligus. Hitam, putih, dan abu-abu tetap.
- **Sebelum diedit** membandingkan hasil edit dengan vektor sebelumnya. **Urungkan** membatalkan satu langkah.

Edit dulu setelah pengaturan hasil vektor pas. Kalau pengaturannya diubah lagi, bentuk yang dihapus bisa muncul kembali.

### Pisahkan jadi set

Untuk satu gambar berisi banyak ikon. Setiap objek menjadi file sendiri tanpa latar. Kalau satu ikon terpecah, pilih jarak **Besar**. Kalau beberapa ikon menyatu, pilih **Kecil**.

### Pattern tanpa sambungan

Menyusun gambar menjadi satu petak persegi yang bisa diulang tanpa terlihat batasnya. Pilih susunan kotak, bata, atau acak, lalu atur jumlah, ukuran, putaran, dan warna latarnya. Kalau ada beberapa gambar di daftar, semuanya bisa dicampur dalam satu pattern.

## Edit cepat

Tab **Edit cepat** di samping **Kode** menampilkan teks, warna, dan font yang ditemukan di kode Anda. Ubah di sana, dan kodenya ikut berubah. Perubahan di tab **Kode** juga langsung terbaca di Edit cepat.

- Warna yang sama di beberapa tempat berubah bersama. Warna yang punya nama variabel sendiri di kode tetap terpisah.
- **Kecepatan** memutar animasi 0.5x sampai 2x. Durasi yang cocok disarankan di bawahnya, klik untuk memakainya. Pilihan ini disimpan sebagai satu baris komentar di atas kode.
- Teks yang disusun dari hitungan, misalnya angka yang berjalan, tidak muncul. Ubah lewat tab **Kode**.
- Kecepatan tidak berpengaruh pada animasi yang menghitung frame sendiri dengan `requestAnimationFrame` tanpa melihat waktu.

### Brand kit

Klik **Brand kit** di Edit cepat untuk menyimpan sampai 8 warna dan 2 font favorit. Anda bisa punya beberapa kit.

- **Terapkan kit** mengganti semua warna dan font sekaligus. Warna gelap diganti warna gelap dan warna terang diganti warna terang. Hitam, putih, dan abu-abu tetap. Klik **Urungkan** untuk membatalkannya.
- Warna kit juga muncul sebagai bulatan di samping setiap warna, jadi satu warna bisa diganti dengan sekali klik.
- Kit tersimpan di browser. Unduh sebagai file `.brand.json` untuk memakainya di perangkat lain.

## Animasi per layer

Buka file SVG lewat **Buka**, atau klik **Animasikan** di Image to Vector. Gambarnya dipecah menjadi beberapa layer di tab **Layer**. Pilih gerakan untuk setiap layer: **Muncul halus**, **Pop**, **Memantul**, **Tergambar sendiri**, **Morph**, atau **Parallax**. Hasilnya dirender seperti animasi lain.

## Cek, frame, dan variasi

- **Cek** di samping **Hasil video** memeriksa durasi, resolusi, FPS, transparansi, frame pertama, dan frame detik ke-5. Loop yang tidak mulus juga ditandai. Kalau videonya transparan, terlihat juga tampilannya di situs yang mengabaikan transparansi.
- **PNG** dan **JPG** di atas preview menyimpan frame yang sedang tampil dalam ukuran penuh.
- **Variasi** merender satu animasi dalam beberapa warna (dari brand kit), teks, dan rasio sekaligus. Klik **Tampilkan dan bandingkan** untuk melihat gambarnya. Variasi yang terlalu mirip ditandai, supaya bisa dihilangkan centangnya.

Di komputer, **Cek**, simpan frame, dan perbandingan variasi harus menunggu kalau ada video yang sedang dirender.

## Paket upload

Buka **Paket Upload** di menu utama. Video yang selesai dirender dan gambar yang sudah menjadi vektor muncul di sini.

1. Isi judul, keyword, dan kategori. **Pakai keyword dan kategori ini untuk semua** menyalinnya ke file lain.
2. Lengkapi yang masih ditandai kuning.
3. Klik **Unduh paket (ZIP)**.

ZIP berisi folder `EPS`, `SVG`, `JPG`, dan `Video`, serta `adobe-stock.csv` dan `shutterstock.csv`. Isi CSV memakai nama file EPS dan video, jadi jangan ganti nama filenya setelah diekstrak. JPG hanya pratinjau. Satu paket paling besar 4 GB.

Judul dan keyword diingat, tetapi video dan gambarnya hilang setelah aplikasi ditutup.

## Template dan video tersimpan

Klik **Template** di atas kotak kode untuk memilih contoh siap pakai. Di komputer semuanya berlatar transparan dan dirender menjadi MOV, jadi bisa ditaruh di atas video lain. Kalau kode lama ikut terganti, klik **Urungkan**.

Template terbuka di **Edit cepat**, jadi teks dan warnanya bisa langsung diganti.

Untuk menyimpan kode sendiri, buka **Template**, isi namanya di bagian **Simpanan Anda**, lalu klik **Simpan**. Durasi, rasio, dan pengaturan lain ikut tersimpan. Menyimpan dengan nama yang sama akan mengganti yang lama.

Simpanan ini ada di browser yang Anda pakai. Menghapus data browser juga menghapusnya, jadi simpan kode yang penting sebagai file proyek.

## Nama, file proyek, dan riwayat

- **Nama file** terisi otomatis dari template atau `<title>` halaman, dan bisa diubah. Ukuran dan FPS ditambahkan sendiri di belakangnya.
- **Simpan** (atau Ctrl+S) mengunduh satu file `.motion.json` berisi kode, pengaturan, dan nama. **Buka** memuatnya kembali, juga di perangkat lain.
- **Riwayat** menyimpan 30 versi terbaru kode Anda secara otomatis di browser. Klik **Pulihkan** untuk mengembalikannya.

## Ukuran file

**Ukuran file** di Hasil video bawaannya **Bebas**, dan itu yang terbaik untuk microstock. Untuk WhatsApp atau media sosial, pilih batas 25, 50, 100 MB, atau isi sendiri. Kualitas hanya diturunkan kalau videonya memang tidak muat.

- Batas ini berlaku untuk MP4, dan di website juga untuk MOV berwarna. MOV lain selalu menyimpan kualitas penuh.
- **Perkirakan ukuran file** mencoba sebagian kecil video. Hasilnya bisa meleset kalau isi videonya berubah-ubah.
- Kalau video tetap lebih besar dari batas, ada peringatan di daftar antrean. Pilih 1080p, 30 FPS, atau durasi lebih pendek.

## Preset ekspor

Preset mengatur semuanya sekaligus, kecuali durasi.

| Preset | Isinya |
|---|---|
| Adobe Stock 4K | 16:9, 4K, 30 FPS, MOV |
| Shutterstock Alpha | 16:9, 1080p, 30 FPS, MOV transparan |
| Reels 9:16 | 9:16, 1080p, 30 FPS, MP4 |

Untuk membuat preset sendiri, atur dulu pilihannya, lalu klik **Simpan preset**.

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

## Font

Enam font sudah ditanam dan hasilnya sama di semua perangkat: **Montserrat**, **Inter**, **Poppins** (400, 600, 700, 900), **Archivo Black**, **Bebas Neue**, dan **Playfair Display**. Cukup tulis namanya di kode, misalnya `font-family: Montserrat`. Lisensinya SIL Open Font License, ada di `public/font-licenses.txt`.

Font lain hanya tampil benar kalau terpasang di perangkatnya.

## Memperbaiki error

Kalau kodenya error, pesan di bawah preview menyebutkan nomor barisnya. **Tampilkan baris** membuka baris itu di editor. **Salin untuk Claude** menyalin error, pengaturan, dan kodenya, siap ditempel ke Claude.

## Memilih format

| Kebutuhan | Pilihan |
|---|---|
| Media sosial dan video biasa | MP4, 1080p |
| Greenscreen | MP4, dengan latar hijau di dalam kode |
| Kualitas tertinggi untuk microstock | MOV (ProRes 422 HQ), ukuran filenya besar |
| Latar transparan | Latar **Transparan**, otomatis menjadi MOV (PNG dengan alpha) |

**Film grain** menambah bintik sangat halus supaya gradasi warna tidak terlihat bergaris. Mulai dari **Tipis**. Ukuran file MP4 menjadi jauh lebih besar, dan efeknya hanya terlihat di video hasil render. Video transparan tidak memakainya.

Shutterstock dan Adobe Stock meminta durasi 5 sampai 60 detik.

4K memakan waktu beberapa kali lebih lama dan butuh lebih banyak memori.

## Kalau ada masalah

| Masalah | Solusi |
|---|---|
| "Memori komputer habis" | Tutup program lain, atau pilih 1080p |
| "Kode Anda berhenti merespons" | Ada perulangan tanpa akhir di kode |
| "Layanan render tidak berjalan" | Buka lagi **Mulai Aplikasi.bat** |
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
- `public/tutorial/` berisi tutorial bergambar, dibuka lewat tombol **Tutorial** di menu utama. `node scripts/tutorial-pictures.js` mengambil ulang gambarnya dari aplikasi yang sedang berjalan.
- `src/lib/indonesian.ts` berisi terjemahan. Teks Inggris adalah kuncinya, dan TypeScript menolak teks yang belum diterjemahkan.
- `src/lib/fonts.ts` berisi font tanam.
- `src/lib/codeFields.ts` mencari teks, warna, dan font di kode untuk Edit cepat. `src/lib/brand.ts` memasangkan warna brand kit, dan `src/lib/speed.ts` membaca kecepatannya.
- `src/lib/previewRuntime.js` mengendalikan waktu di dalam animasi, baik saat preview maupun render.
- `src/vector/` berisi Image to Vector: `flatten.ts` membersihkan warna, `gradient.ts` mengenali gradasi, `trace.ts` dan `fitCurve.ts` membuat bentuk, `exportVector.ts` menulis SVG dan EPS.
- `src/vector/edits.ts` mencatat perubahan warna dan bentuk tanpa mengubah hasil tracing. `splitSheet.ts` memisahkan objek, dan `pattern.ts` menyusun pattern.
- `src/scene/` berisi animasi per layer.
- `src/lib/stills.ts` mengambil gambar satu frame dari kedua perender. `src/lib/compareStills.ts` menilai loop dan kemiripan.
- `src/upload/` berisi paket upload: `metadata.ts` menulis CSV, dan `zipBlobs.ts` menulis ZIP tanpa memuat video ke memori.
- `src/mobile/` merender video di browser untuk website, tanpa server. `src/lib/website.ts` menandai versi website.
- `server/standalone.ts` adalah server versi portable, tanpa Vite.
- `server/renderVideo.ts` memotret setiap frame dengan Chrome dan menyusunnya dengan FFmpeg.
