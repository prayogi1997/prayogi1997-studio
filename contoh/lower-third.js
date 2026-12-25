// Nama pembicara (lower third) dengan latar transparan. Taruh di atas video wawancara atau vlog.
// Durasi yang disarankan: 6 detik. Bisa 16:9 maupun 9:16.

// ===== UBAH TEKS DAN WARNA DI SINI =====
const NAMA = 'Rani Prameswari'
const JABATAN = 'Pemilik Kedai Kopi Senja'

const WARNA_NAMA = '#FFFFFF'
const TEKS_NAMA = '#14213D'
const WARNA_JABATAN = '#0B9E86'
const TEKS_JABATAN = '#FFFFFF'
const WARNA_AKSEN = '#FFC233'
// =======================================

const DURASI = 6
const FONT = '"Segoe UI Black", "Arial Black", sans-serif'
const FONT_KECIL = '"Segoe UI Semibold", "Segoe UI", Arial, sans-serif'

const batas = (x) => Math.max(0, Math.min(1, x))
const waktu = (t, mulai, lama) => batas((t - mulai) / lama)
const keluar = (x) => 1 - Math.pow(1 - x, 4)
const halus = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

const kanvas = document.createElement('canvas').getContext('2d')
function lebarTeks(teks, font) {
  kanvas.font = font
  return kanvas.measureText(teks).width
}

function draw(svg, width, height, frame, progress) {
  const t = progress * DURASI
  const tegak = height > width
  const kiri = tegak ? 70 : 130
  const bawah = tegak ? height * 0.74 : height - 130
  const ruang = width - kiri * 2 - 26

  // Teks panjang otomatis mengecil supaya tetap muat.
  let besarNama = 84
  const panjangNama = lebarTeks(NAMA, `900 ${besarNama}px ${FONT}`) + 80
  besarNama *= Math.min(1, ruang / panjangNama)
  let besarJabatan = 46
  const panjangJabatan = lebarTeks(JABATAN, `600 ${besarJabatan}px ${FONT_KECIL}`) + 80
  besarJabatan *= Math.min(1, ruang / panjangJabatan)

  const lebarNama = Math.min(ruang, panjangNama)
  const lebarJabatan = Math.min(ruang, panjangJabatan)
  const tinggiNama = 132
  const tinggiJabatan = 78
  const atas = bawah - tinggiNama - tinggiJabatan

  // Masuk di awal, keluar di akhir
  const batang = keluar(waktu(t, 0.15, 0.5)) * (1 - halus(waktu(t, 5.4, 0.4)))
  const nama = halus(waktu(t, 0.45, 0.6)) * (1 - halus(waktu(t, 5, 0.5)))
  const jabatan = halus(waktu(t, 0.75, 0.6)) * (1 - halus(waktu(t, 4.85, 0.5)))
  const teksNama = keluar(waktu(t, 0.75, 0.7))
  const teksJabatan = keluar(waktu(t, 1.05, 0.7))

  // Kilau tipis yang lewat satu kali di tengah
  const kilau = halus(waktu(t, 2.6, 0.9))
  const tinggiBatang = (tinggiNama + tinggiJabatan) * batang
  const x = kiri + 26

  svg.innerHTML = `
    <clipPath id="nama"><rect x="${x}" y="${atas}" width="${lebarNama * nama}" height="${tinggiNama}"/></clipPath>
    <clipPath id="jabatan"><rect x="${x}" y="${atas + tinggiNama}" width="${lebarJabatan * jabatan}" height="${tinggiJabatan}"/></clipPath>
    <g clip-path="url(#nama)">
      <rect x="${x}" y="${atas}" width="${lebarNama}" height="${tinggiNama}" fill="${WARNA_NAMA}"/>
      <path d="M${x - 160 + kilau * (lebarNama + 200)} ${atas} h50 l-60 ${tinggiNama} h-50 z" fill="${WARNA_AKSEN}" opacity="0.55"/>
      <text x="${x + 38 - (1 - teksNama) * 90}" y="${atas + tinggiNama / 2 + besarNama * 0.35}" fill="${TEKS_NAMA}"
        font-family='${FONT}' font-weight="900" font-size="${besarNama}">${NAMA}</text>
    </g>
    <g clip-path="url(#jabatan)">
      <rect x="${x}" y="${atas + tinggiNama}" width="${lebarJabatan}" height="${tinggiJabatan}" fill="${WARNA_JABATAN}"/>
      <text x="${x + 40 - (1 - teksJabatan) * 90}" y="${atas + tinggiNama + tinggiJabatan / 2 + besarJabatan * 0.34}" fill="${TEKS_JABATAN}"
        font-family='${FONT_KECIL}' font-weight="600" font-size="${besarJabatan}">${JABATAN}</text>
    </g>
    <rect x="${kiri}" y="${bawah - tinggiBatang}" width="26" height="${tinggiBatang}" fill="${WARNA_AKSEN}"/>`
}
