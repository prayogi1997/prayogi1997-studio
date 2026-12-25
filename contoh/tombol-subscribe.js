// Tombol subscribe yang diklik, lalu loncengnya berbunyi. Latar transparan.
// Durasi yang disarankan: 5 detik. Bisa 16:9 maupun 9:16.

// ===== UBAH TEKS DAN WARNA DI SINI =====
const SEBELUM = 'Subscribe'
const SESUDAH = 'Subscribed'

const WARNA_SEBELUM = '#F0243C'
const WARNA_SESUDAH = '#1F2A44'
const WARNA_TEKS = '#FFFFFF'
const WARNA_LONCENG = '#FFC83D'
// =======================================

const DURASI = 5
const KLIK = 1.6 // detik saat tombol diklik
const FONT = '"Segoe UI Black", "Arial Black", sans-serif'
const BESAR = 104

const batas = (x) => Math.max(0, Math.min(1, x))
const antara = (a, b, k) => a + (b - a) * k
const waktu = (t, mulai, lama) => batas((t - mulai) / lama)
const keluar = (x) => 1 - Math.pow(1 - x, 4)
const halus = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const pegas = (x) => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2)

const kanvas = document.createElement('canvas').getContext('2d')
function lebarTeks(teks) {
  kanvas.font = `900 ${BESAR}px ${FONT}`
  return kanvas.measureText(teks).width
}

function draw(svg, width, height, frame, progress) {
  const t = progress * DURASI
  const sudahKlik = t >= KLIK
  const ganti = halus(waktu(t, KLIK, 0.35))

  // Tombol muncul memantul, tertekan saat diklik, lalu mengecil hilang.
  const muncul = pegas(waktu(t, 0.15, 0.55))
  const hilang = 1 - halus(waktu(t, 4.4, 0.4))
  const tekan = 1 - 0.1 * Math.sin(waktu(t, KLIK - 0.12, 0.3) * Math.PI)
  const ukuranLayar = height > width ? 1.05 : 1.15
  const skala = Math.max(0, muncul * hilang * tekan * ukuranLayar)

  const tinggi = 210
  const ruangLonceng = 130 * ganti
  const lebar = antara(lebarTeks(SEBELUM), lebarTeks(SESUDAH), ganti) + 150 + ruangLonceng
  const teksX = -ruangLonceng / 2

  // Lonceng berayun makin pelan
  const sejak = Math.max(0, t - KLIK - 0.3)
  const ayun = Math.sin(sejak * 22) * 24 * Math.exp(-sejak * 2.2)
  const lonceng = pegas(waktu(t, KLIK + 0.15, 0.4)) * (sudahKlik ? 1 : 0)

  // Garis kecil memancar dari tombol saat diklik
  let pancaran = ''
  const pancar = waktu(t, KLIK, 0.55)
  if (pancar > 0 && pancar < 1) {
    for (let i = 0; i < 14; i++) {
      const sudut = (i / 14) * Math.PI * 2 + 0.2
      const awal = 0.95 + keluar(pancar) * 0.35
      const akhir = awal + 0.2 * Math.sin(pancar * Math.PI)
      const px = Math.cos(sudut) * (lebar / 2 + 40)
      const py = Math.sin(sudut) * (tinggi / 2 + 70)
      pancaran += `<line x1="${px * awal}" y1="${py * awal}" x2="${px * akhir}" y2="${py * akhir}"
        stroke="${i % 2 ? WARNA_LONCENG : WARNA_SEBELUM}" stroke-width="14" stroke-linecap="round"/>`
    }
  }

  // Panah kursor datang dari kanan bawah, klik, lalu pergi
  const datang = halus(waktu(t, 0.7, 0.75))
  const pergi = halus(waktu(t, KLIK + 0.45, 0.6))
  const kursorX = antara(antara(620, 130, datang), 560, pergi)
  const kursorY = antara(antara(520, 25, datang), 560, pergi)
  const kursorTampak = waktu(t, 0.7, 0.2) * (1 - waktu(t, KLIK + 0.8, 0.2))
  const kursorTekan = 1 - 0.18 * Math.sin(waktu(t, KLIK - 0.12, 0.3) * Math.PI)

  const teks = (isi, tampak, geser) => `<text x="${teksX}" y="${BESAR * 0.36 + geser}" opacity="${tampak}"
    fill="${WARNA_TEKS}" text-anchor="middle" font-family='${FONT}' font-weight="900" font-size="${BESAR}">${isi}</text>`

  svg.innerHTML = `
    <g transform="translate(${width / 2} ${height / 2}) scale(${skala})">
      ${pancaran}
      <clipPath id="tombol"><rect x="${-lebar / 2}" y="${-tinggi / 2}" width="${lebar}" height="${tinggi}" rx="42"/></clipPath>
      <g clip-path="url(#tombol)">
        <rect x="${-lebar / 2}" y="${-tinggi / 2}" width="${lebar}" height="${tinggi}" fill="${WARNA_SEBELUM}"/>
        <circle cx="130" cy="25" r="${ganti * lebar}" fill="${WARNA_SESUDAH}"/>
        ${teks(SEBELUM, 1 - ganti, -ganti * 120)}
        ${teks(SESUDAH, ganti, (1 - ganti) * 120)}
        <g transform="translate(${lebar / 2 - 118} -52) rotate(${ayun}) scale(${lonceng})" fill="${WARNA_LONCENG}">
          <path d="M0 0 C34 0 42 26 42 54 L54 82 H-54 L-42 54 C-42 26 -34 0 0 0 Z"/>
          <circle cy="0" r="10"/><path d="M-17 90 H17 A17 17 0 0 1 -17 90 Z"/>
        </g>
      </g>
    </g>
    <g transform="translate(${width / 2 + kursorX} ${height / 2 + kursorY}) scale(${2.1 * kursorTekan})" opacity="${kursorTampak}">
      <path d="M0 0 V62 L15 48 L25 72 L37 67 L27 44 H47 Z" fill="#FFFFFF" stroke="#14213D" stroke-width="5" stroke-linejoin="round"/>
    </g>`
}
