// Opener festival kopi: biji kopi menjadi motif batik kawung, lalu judul muncul.
// Durasi yang disarankan: 10 detik. Bisa 16:9 maupun 9:16, dan berulang tanpa putus.

// ===== UBAH TEKS DAN WARNA DI SINI =====
const JUDUL = ['FESTIVAL', 'KOPI', 'NUSANTARA']
const TANGGAL = '14–16 Agustus 2027'
const TEMPAT = 'Taman Kota, pukul 09.00–21.00'

const KUNING = '#F6B01A'
const MARUN = '#43122B'
const MERAH = '#E5402F'
const TOSKA = '#0E8C80'
const PUTIH = '#FFFFFF'

// Latar di awal dan akhir. 'none' = transparan. Ganti dengan KUNING untuk latar penuh.
const LATAR = 'none'
// =======================================

const FONT = '"Segoe UI Black", "Arial Black", sans-serif'
const FONT_KECIL = '"Segoe UI Semibold", "Segoe UI", Arial, sans-serif'
const UBIN = 180

// Warna latar dan kelopak untuk setiap ubin
const PASANGAN = [
  [KUNING, MARUN],
  [MERAH, KUNING],
  [TOSKA, PUTIH],
  [MARUN, MERAH],
]

const batas = (x) => Math.max(0, Math.min(1, x))
const antara = (a, b, k) => a + (b - a) * k
const waktu = (t, mulai, lama) => batas((t - mulai) / lama)
const keluar = (x) => 1 - Math.pow(1 - x, 4)
const masuk = (x) => x * x * x
const halus = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const pegas = (x) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2)

// Satu biji kopi dengan garis tengah melengkung
function biji(ukuran, warna, garis) {
  const a = ukuran * 0.315
  const b = ukuran * 0.19
  return `<ellipse rx="${a}" ry="${b}" fill="${warna}"/>
    <path d="M${-a * 0.86} 0 C${-a * 0.3} ${-b * 0.75} ${a * 0.3} ${b * 0.75} ${a * 0.86} 0"
      fill="none" stroke="${garis}" stroke-width="${ukuran * 0.032}" stroke-linecap="round"/>`
}

// buka 0 = satu biji, buka 1 = bunga kawung dengan empat kelopak
function kawung(ukuran, warna, garis, buka) {
  let isi = ''
  for (let i = 3; i >= 0; i--) {
    isi += `<g transform="rotate(${45 + 90 * i * buka}) translate(${ukuran * 0.355 * buka} 0)">
      ${biji(ukuran, warna, garis)}</g>`
  }
  return isi
}

const kanvas = document.createElement('canvas').getContext('2d')
function ukurJudul(teks, lebar) {
  kanvas.font = `900 100px ${FONT}`
  const ukuran = kanvas.measureText(teks)
  const skala = lebar / (ukuran.actualBoundingBoxRight + ukuran.actualBoundingBoxLeft)
  return {
    font: 100 * skala,
    tinggi: ukuran.actualBoundingBoxAscent * skala,
    geser: ukuran.actualBoundingBoxLeft * skala,
  }
}

function draw(svg, width, height, frame, progress) {
  const t = progress * 10
  const tegak = height > width
  const tengahX = width / 2
  const tengahY = height / 2
  const kolom = Math.ceil(width / UBIN / 2) * 2 + 1
  const baris = Math.ceil(height / UBIN / 2) * 2 + 1
  const jauh = Math.hypot(kolom / 2, baris / 2)

  // Saat ubin menutup layar penuh, warna latar diganti tanpa terlihat.
  const latar = t > 3.3 && t < 8.35 ? MARUN : LATAR
  let isi = `<rect width="${width}" height="${height}" fill="${latar}"/>`

  // ----- Ubin kawung -----
  for (let r = 0; r < baris; r++) {
    for (let k = 0; k < kolom; k++) {
      const dx = k - (kolom - 1) / 2
      const dy = r - (baris - 1) / 2
      const jarak = Math.hypot(dx, dy) / jauh
      const areaTeks = tegak ? r >= 4 : k < kolom - 4
      const urutan = tegak ? (r - 4) / (baris - 4) : 1 - k / (kolom - 4)

      let skala = keluar(waktu(t, 2.1 + jarak * 0.65, 0.45))
      if (areaTeks) {
        const acak = ((k * 7 + r * 3) % 5) * 0.04
        skala *= 1 - halus(waktu(t, 3.4 + urutan * 0.4 + acak, 0.45))
        skala += keluar(waktu(t, 7.6 + (1 - urutan) * 0.2 + acak, 0.4))
      }
      skala *= 1 - halus(waktu(t, 8.4 + (1 - jarak) * 0.4, 0.4))
      // Ubin tengah digantikan oleh bunga penutup
      if (skala <= 0.001 || (t > 8.4 && dx === 0 && dy === 0)) continue

      // Gelombang putaran 90 derajat berjalan melintasi motif
      const gelombang = (k + r) * 0.07
      const putar1 = halus(waktu(t, 4.3 + gelombang, 0.8))
      const putar2 = halus(waktu(t, 6 + gelombang, 0.8))
      // Mengecil saat berputar supaya tidak menabrak ubin sebelah
      const kecil = 1 - 0.27 * Math.sin((putar1 + putar2) * Math.PI) ** 2
      const [dasar, kelopak] = PASANGAN[(dx + dy + 400) % 4]
      const x = tengahX + dx * UBIN
      const y = tengahY + dy * UBIN
      // Sedikit lebih besar supaya tidak ada celah di antara ubin
      const sisi = UBIN + 1
      isi += `<g transform="translate(${x} ${y}) scale(${skala})">
        <rect x="${-sisi / 2}" y="${-sisi / 2}" width="${sisi}" height="${sisi}" fill="${dasar}"/>
        <g transform="rotate(${90 * (putar1 + putar2)}) scale(${kecil})">${kawung(UBIN, kelopak, dasar, 1)}</g></g>`
    }
  }

  // ----- Biji pembuka dan penutup -----
  if (t < 2.75 || t > 8.4) {
    const besar = 760
    let y = tengahY
    let gepeng = 0
    let buka = 0
    let ukuran = besar
    let sudut = 0
    if (t < 5) {
      const jatuh = waktu(t, 0.05, 0.55)
      y = antara(-300, tengahY, masuk(jatuh))
      sudut = -200 * (1 - jatuh)
      const pantul = waktu(t, 0.6, 0.6)
      if (t >= 0.6) {
        y -= Math.sin(pantul * Math.PI) * 110
        gepeng = Math.exp(-pantul * 7) * 0.3 * (1 - pantul)
      }
      buka = t < 1.2 ? 0 : pegas(waktu(t, 1.2, 0.7))
      ukuran = antara(besar, UBIN, halus(waktu(t, 2, 0.6)))
      sudut += 90 * halus(waktu(t, 1.2, 1.2))
    } else {
      ukuran = antara(UBIN, besar, keluar(waktu(t, 8.4, 0.7)))
      buka = 1 - halus(waktu(t, 8.95, 0.45))
      const lompat = waktu(t, 9.4, 0.55)
      gepeng = Math.sin(waktu(t, 9.25, 0.25) * Math.PI) * 0.15
      y = antara(tengahY, -300, masuk(lompat))
      sudut = 160 * masuk(lompat)
    }
    isi += `<g transform="translate(${tengahX} ${y}) scale(${1 + gepeng} ${1 - gepeng}) rotate(${sudut})">
      ${kawung(ukuran, MARUN, KUNING, buka)}</g>`
  }

  // ----- Judul -----
  if (t > 3.8 && t < 8) {
    const kiri = tegak ? 80 : 110
    const lebar = tegak ? width - 160 : 1120
    const jarakBaris = 34
    const ukuran = JUDUL.map((teks) => ukurJudul(teks, lebar))
    const tinggiJudul = ukuran.reduce((n, u) => n + u.tinggi + jarakBaris, 0)
    const tinggiSemua = tinggiJudul + 150
    const atas = tegak ? 690 : 0
    let y = atas + (height - atas - tinggiSemua) / 2

    JUDUL.forEach((teks, i) => {
      const u = ukuran[i]
      const naik = keluar(waktu(t, 4 + i * 0.14, 0.7))
      const pergi = masuk(waktu(t, 7.25 + i * 0.07, 0.4))
      const geser = (1 - naik - pergi) * (u.tinggi + 20)
      const dasar = y + u.tinggi + (naik < 1 ? geser : -pergi * (u.tinggi + 20))
      isi += `<clipPath id="baris${i}"><rect x="0" y="${y - 8}" width="${width}" height="${u.tinggi + 16}"/></clipPath>
        <g clip-path="url(#baris${i})"><text x="${kiri + u.geser}" y="${dasar}" fill="${i === 1 ? KUNING : PUTIH}"
          font-family='${FONT}' font-weight="900" font-size="${u.font}">${teks}</text></g>`
      y += u.tinggi + jarakBaris
    })

    const keterangan = [
      [TANGGAL, 58, KUNING, 66],
      [TEMPAT, 48, PUTIH, 136],
    ]
    keterangan.forEach(([teks, besarFont, warna, turun], i) => {
      const muncul = keluar(waktu(t, 4.65 + i * 0.12, 0.6))
      const hilang = waktu(t, 7.2, 0.25)
      isi += `<text x="${kiri + (1 - muncul) * -50}" y="${y + turun}" opacity="${muncul * (1 - hilang)}"
        fill="${warna}" font-family='${FONT_KECIL}' font-weight="600" font-size="${besarFont}">${teks}</text>`
    })
  }

  svg.innerHTML = isi
}
