// Takes the pictures of public/tutorial again, with their numbers. Start the app first, then:
// node scripts/tutorial-pictures.js http://localhost:5173 [name of one picture]
import path from 'node:path'
import { chromium } from 'playwright-core'

const APP = process.argv[2] ?? 'http://localhost:5173'
const only = process.argv[3]
const FOLDER = path.resolve(import.meta.dirname, '..', 'public', 'tutorial')

const KIT = {
  id: 'senja',
  name: 'Kedai Senja',
  colors: ['#102a43', '#d64545', '#f7c948', '#2cb1bc'],
  titleFont: 'Poppins',
  textFont: 'Inter',
}
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#ffb347"/><stop offset="1" stop-color="#f4615f"/></linearGradient><clipPath id="c"><circle cx="500" cy="500" r="372"/></clipPath></defs><rect width="1000" height="1000" fill="#fff"/><circle cx="500" cy="500" r="422" fill="#17324d"/><g clip-path="url(#c)"><rect width="1000" height="1000" fill="url(#g)"/><circle cx="500" cy="440" r="120" fill="#fff1c1"/><path d="M100 640L335 335L460 490L555 390L900 640V900H100z" fill="#1f6f78"/><path d="M335 335L255 440L278 500L340 474L390 510L458 488z" fill="#fff"/><path d="M100 690Q330 560 520 670T900 620V950H100z" fill="#17324d"/></g></svg>`
const ICONS = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#fff4dc"/>
<path d="M200 300C60 210 90 90 160 90Q190 90 200 125Q210 90 240 90C310 90 340 210 200 300z" fill="#d64545"/>
<path d="M600 80L634 160L720 167L654 223L675 307L600 262L525 307L546 223L480 167L566 160z" fill="#f0a830"/>
<circle cx="1000" cy="195" r="105" fill="#2c7fb8"/><circle cx="1000" cy="195" r="55" fill="#fff"/>
<path d="M200 480Q330 520 300 640Q200 740 110 660Q80 560 200 480z" fill="#3a9d5d"/><path d="M205 510L190 690" stroke="#1f6b3b" stroke-width="12"/>
<rect x="500" y="500" width="200" height="190" rx="20" fill="#17324d"/><rect x="535" y="535" width="130" height="60" fill="#7fd1de"/>
<path d="M1000 480L1115 690H885z" fill="#8a5cc2"/><circle cx="1000" cy="620" r="32" fill="#fff"/></svg>`
const BROKEN = `function draw(ctx, time, w, h) {
  ctx.fillStyle = '#17324d'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'white'
  ctx.arc(w / 2, h / 2, ukuran, 0, 7)
  ctx.fill()
}`

const browser = await chromium.launch({ channel: 'chrome' })

async function openPage(viewport = { width: 1440, height: 810 }, options = {}) {
  const context = await browser.newContext({ viewport, ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(45_000)
  await page.addInitScript((kit) => {
    if (!location.port) return
    localStorage.setItem('brand-kits', JSON.stringify({ state: { kits: [kit], chosenId: kit.id }, version: 0 }))
  }, KIT)
  return page
}

/** Saves a picture with a number at the corner of each place, or after it if it is text. `area`: only what is around these. */
async function shoot(page, name, places = [], { area, padding = 16 } = {}) {
  const boxes = []
  for (const place of places) {
    const mark = await place.evaluate((element) => {
      const { left, top } = element.getBoundingClientRect()
      if (!element.matches('h2, h3, h4, label, span, legend')) return { x: left, y: top }
      const range = document.createRange()
      range.selectNodeContents(element)
      const text = range.getBoundingClientRect()
      return { x: text.right + 20, y: text.top + text.height / 2 }
    })
    boxes.push(mark)
  }
  await page.evaluate((boxes) => {
    const parent = document.querySelector('dialog[open]') ?? document.body
    boxes.forEach(({ x, y }, i) => {
      const mark = document.createElement('b')
      mark.className = 'tutorial-mark'
      mark.textContent = i + 1
      mark.style.cssText =
        `position:fixed;left:${Math.max(15, x)}px;top:${Math.max(15, y)}px;translate:-50% -50%;z-index:99;` +
        'display:grid;place-items:center;width:26px;height:26px;border-radius:50%;border:2px solid #fff;background:#d92f3a;color:#fff;font:700 14px/1 Segoe UI,sans-serif'
      parent.append(mark)
    })
  }, boxes)
  let clip
  if (area) {
    const around = []
    for (const place of area) around.push(await place.boundingBox())
    const size = page.viewportSize()
    const left = Math.max(0, Math.min(...around.map(({ x }) => x)) - padding)
    const top = Math.max(0, Math.min(...around.map(({ y }) => y)) - padding)
    const right = Math.min(size.width, Math.max(...around.map(({ x, width }) => x + width)) + padding)
    const bottom = Math.min(size.height, Math.max(...around.map(({ y, height }) => y + height)) + padding)
    clip = { x: left, y: top, width: right - left, height: bottom - top }
  }
  await page.screenshot({ path: path.join(FOLDER, `${name}.jpg`), type: 'jpeg', quality: 84, clip })
  await page.evaluate(() => document.querySelectorAll('.tutorial-mark').forEach((mark) => mark.remove()))
  console.log(name)
}

const button = (page, name, exact = true) => page.getByRole('button', { name, exact })

async function openTemplate(page, name) {
  await page.goto(`${APP}/#/motion`)
  await button(page, 'Template').click()
  await button(page, `Buka ${name}`).click()
  await page.waitForTimeout(1500)
}
async function showFrame(page, frame) {
  if (await button(page, 'Jeda').isVisible()) await button(page, 'Jeda').click()
  await page.getByRole('slider', { name: 'Timeline' }).fill(String(frame))
  await page.waitForTimeout(700)
  await page.mouse.move(2, 2)
}
async function addPicture(page, name, svg) {
  await page.goto(`${APP}/#/vector`)
  const data = await page.evaluate(async (svg) => {
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL().split(',')[1]
  }, svg)
  await page.getByLabel('Tambah gambar').setInputFiles({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  await page.getByTestId('summary').filter({ hasText: 'EPS' }).waitFor()
  await page.waitForTimeout(500)
}

const PICTURES = {
  async menu() {
    const page = await openPage({ width: 1200, height: 700 })
    await page.goto(APP)
    const link = (name) => page.getByRole('link', { name })
    await page.waitForTimeout(500)
    await shoot(page, 'menu', [link(/Html to Video/), link(/Image to Vector/), link(/Paket Upload/), link('Tutorial'), page.getByRole('group', { name: 'Bahasa' })])
  },

  async template() {
    const page = await openPage()
    await openTemplate(page, 'Lower third')
    await button(page, 'Template').click()
    await page.waitForTimeout(900)
    await shoot(page, 'template', [button(page, 'Buka Lower third'), page.getByLabel('Nama untuk kode sekarang')])
  },

  async video() {
    const page = await openPage()
    await openTemplate(page, 'Subscribe button')
    await button(page, 'Render video').click()
    await page.getByText('Video Anda sudah siap').waitFor({ timeout: 120_000 })
    await showFrame(page, 146)
    await shoot(page, 'video', [
      button(page, 'Template'),
      button(page, 'Putar'),
      page.getByRole('heading', { name: 'Hasil video' }),
      button(page, 'Render video'),
      page.getByRole('banner').getByRole('button', { name: 'Unduh' }),
    ])
    await button(page, /^Hapus Subscribe/).click()
    await page.waitForTimeout(500)
  },

  async 'edit-cepat'() {
    const page = await openPage({ width: 1440, height: 1900 })
    await openTemplate(page, 'Lower third')
    const heading = (name) => page.getByRole('heading', { name, exact: true })
    await shoot(page, 'edit-cepat', [heading('Teks'), heading('Warna dan font'), button(page, 'Brand kit'), heading('Kecepatan')], {
      area: [page.getByRole('tablist').first(), heading('Kecepatan'), button(page, 'Template'), page.getByText('Pas dengan', { exact: false }).or(page.getByLabel('Kecepatan')).first()],
    })
  },

  async 'brand-kit'() {
    const page = await openPage({ width: 1100, height: 620 })
    await openTemplate(page, 'Lower third')
    await button(page, 'Brand kit').click()
    await page.waitForTimeout(400)
    await shoot(page, 'brand-kit', [button(page, 'Kit baru'), button(page, 'Terapkan kit'), button(page, 'Ubah Kedai Senja'), button(page, 'Simpan Kedai Senja sebagai file')])
  },

  async error() {
    const page = await openPage()
    const saved = { state: { code: BROKEN, settings: {}, name: 'Lingkaran' }, version: 2 }
    await page.addInitScript((value) => location.port && localStorage.setItem('html-to-video-motion', value), JSON.stringify(saved))
    await page.goto(`${APP}/#/motion`)
    await page.getByRole('tab', { name: 'Kode' }).click()
    await button(page, 'Salin untuk Claude').waitFor()
    await page.waitForTimeout(2500)
    await shoot(page, 'error', [page.getByRole('tab', { name: 'Kode' }), button(page, 'Tempel'), button(page, 'Tampilkan baris'), button(page, 'Salin untuk Claude')])
  },

  async layer() {
    const page = await openPage({ width: 1440, height: 900 })
    await addPicture(page, 'ikon.png', ICONS)
    await button(page, 'Animasikan').click()
    await page.getByLabel('Animasi semua layer').waitFor()
    await page.getByLabel('Animasi semua layer').selectOption({ label: 'Memantul' })
    await page.waitForTimeout(1500)
    await showFrame(page, 45)
    await shoot(page, 'layer', [
      page.getByRole('tab', { name: 'Layer' }),
      page.getByLabel('Animasi semua layer'),
      page.getByLabel('Muncul bergantian'),
      page.getByLabel('Nama layer').first(),
    ])
  },

  async preview() {
    const page = await openPage()
    await openTemplate(page, 'Lower third')
    await button(page, 'Area aman').click()
    await showFrame(page, 170)
    await shoot(page, 'preview', [
      button(page, 'Simpan frame ini sebagai PNG'),
      button(page, 'Ulangi'),
      button(page, 'Area aman'),
      button(page, 'Putar'),
      button(page, 'Loop'),
      button(page, 'Layar penuh'),
    ])
  },

  async pengaturan() {
    const page = await openPage({ width: 1440, height: 1300 })
    await openTemplate(page, 'Lower third')
    const group = (name) => page.getByRole('radiogroup', { name, exact: true })
    await group('Latar').getByRole('radio', { name: 'Warna' }).check()
    await group('Format video').getByRole('radio', { name: 'MP4' }).check()
    const panel = page.getByRole('region', { name: 'Hasil video' })
    await shoot(
      page,
      'pengaturan',
      [
        page.getByLabel('Preset ekspor'),
        group('Pilihan durasi').or(page.getByRole('radiogroup').filter({ hasText: '60s' })).first(),
        group('Rasio'),
        group('Resolusi'),
        group('Latar'),
        group('FPS'),
        group('Format video'),
        group('Batas ukuran dalam MB'),
        group('Film grain'),
      ],
      { area: [panel], padding: 0 },
    )
  },

  async cek() {
    const page = await openPage({ width: 1200, height: 720 })
    await openTemplate(page, 'Lower third')
    await button(page, 'Cek').click()
    await page.getByRole('list', { name: 'Frame' }).waitFor()
    await page.waitForTimeout(400)
    await shoot(page, 'cek')
  },

  async variasi() {
    const page = await openPage({ width: 1200, height: 800 })
    await openTemplate(page, 'Lower third')
    await button(page, 'Variasi').click()
    await page.getByRole('checkbox', { name: 'Kedai Senja' }).check()
    await page.getByLabel('Teks baru, satu per baris').fill('Sari Dewi\nBudi Hartono')
    await button(page, 'Tampilkan dan bandingkan').click()
    await page.waitForFunction(() => document.querySelectorAll('dialog li img').length === 4)
    await page.waitForTimeout(400)
    await shoot(page, 'variasi', [
      page.getByRole('group', { name: 'Warna', exact: true }),
      page.getByRole('group', { name: 'Rasio', exact: true }),
      page.getByText('Ganti teks ini'),
      button(page, 'Tampilkan dan bandingkan'),
      button(page, 'Render 4 video'),
    ])
  },

  async antrean() {
    const page = await openPage()
    await openTemplate(page, 'Lower third')
    await page.getByLabel(/^Durasi sendiri|detik, 1/).first().fill('2')
    await button(page, 'Variasi').click()
    await page.getByLabel('Teks baru, satu per baris').fill('Sari Dewi\nBudi Hartono\nAyu Lestari')
    await button(page, 'Render 3 video').click()
    await page.getByText('Video Anda sudah siap').first().waitFor({ timeout: 120_000 })
    await page.waitForTimeout(1200)
    const list = page.getByRole('list', { name: 'Antrean render' })
    await shoot(page, 'antrean', [], { area: [page.getByRole('banner'), list], padding: 0 })
    for (const name of ['Sari Dewi', 'Budi Hartono', 'Ayu Lestari']) {
      await list.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: /^(Hapus|Batalkan)/ }).click()
      await page.waitForTimeout(700)
    }
  },

  async proyek() {
    const page = await openPage()
    await openTemplate(page, 'Lower third')
    const bar = page.getByRole('region', { name: 'Proyek' })
    await shoot(page, 'proyek', [page.getByLabel('Nama file'), button(page, 'Simpan file proyek'), button(page, 'Buka file proyek'), button(page, 'Riwayat')], { area: [bar], padding: 8 })
  },

  async vektor() {
    const page = await openPage()
    await addPicture(page, 'logo-gunung.png', LOGO)
    await shoot(page, 'vektor', [
      button(page, 'Tambah'),
      page.getByRole('slider'),
      page.getByRole('tab', { name: 'Hasil vektor' }),
      button(page, 'Unduh EPS'),
      button(page, 'Unduh semua (ZIP)'),
    ])
  },

  async 'edit-gambar'() {
    const page = await openPage({ width: 1440, height: 900 })
    await addPicture(page, 'ikon.png', ICONS)
    await page.getByRole('tab', { name: 'Edit gambar' }).click()
    await page.getByRole('list', { name: 'Warna' }).waitFor()
    await page.waitForTimeout(500)
    const box = await page.getByAltText('Hasil vektor').boundingBox()
    await page.mouse.click(box.x + (box.width * 200) / 1200, box.y + (box.height * 200) / 800)
    await page.mouse.move(2, 2)
    await shoot(page, 'edit-gambar', [
      page.getByRole('tab', { name: 'Edit gambar' }),
      page.getByTestId('chosen').locator('path'),
      button(page, 'Hapus bentuk (1)'),
      page.getByRole('list', { name: 'Warna' }),
      button(page, 'Pisahkan jadi set'),
      button(page, 'Pattern tanpa sambungan'),
    ])
    await button(page, 'Pisahkan jadi set').click()
    await page.waitForTimeout(700)
    await shoot(page, 'set', [
      page.getByRole('radiogroup', { name: 'Gabungkan bagian yang berjarak' }),
      page.getByLabel('Nama', { exact: true }),
      page.getByRole('dialog').getByRole('button', { name: /^Unduh \d/ }),
      page.getByLabel('Objek 1'),
    ])
    await page.keyboard.press('Escape')
    await button(page, 'Pattern tanpa sambungan').click()
    await page.getByLabel('Pakai setiap objek').check()
    await page.waitForTimeout(900)
    await shoot(page, 'pattern', [
      page.getByLabel('Pakai setiap objek'),
      page.getByRole('radiogroup', { name: 'Susunan' }),
      page.getByLabel('Ukuran objek'),
      page.getByLabel('Warna latar'),
      button(page, 'Unduh pattern EPS'),
    ])
  },

  async paket() {
    const page = await openPage({ width: 1200, height: 720 })
    await addPicture(page, 'ikon-lucu.png', ICONS)
    await page.evaluate(() => (location.hash = '#/upload'))
    await page.getByLabel('Judul').fill('Colorful flat icon set with heart, star and leaf')
    await page.getByLabel('Keyword, dipisah').fill('icon, flat, set, heart, star, leaf, colorful, simple, shape, symbol, vector, design')
    await page.getByLabel('Kategori Adobe Stock').selectOption('Graphic Resources')
    await page.getByLabel('Kategori Shutterstock').selectOption('Signs/Symbols')
    await page.waitForTimeout(300)
    await shoot(page, 'paket', [
      page.getByLabel('Judul'),
      page.getByLabel('Keyword, dipisah'),
      page.getByLabel('Kategori Adobe Stock'),
      button(page, 'Unduh paket (ZIP)'),
    ])
  },

  async hp() {
    const page = await openPage({ width: 390, height: 780 }, { isMobile: true, hasTouch: true })
    await openTemplate(page, 'Subscribe button')
    await showFrame(page, 90)
    await page.evaluate(() => document.querySelectorAll('*').forEach((element) => (element.scrollTop = 0)))
    await page.waitForTimeout(400)
    await shoot(page, 'hp')
  },
}

try {
  for (const [name, take] of Object.entries(PICTURES)) {
    if (only && name !== only) continue
    try {
      await take()
    } catch (error) {
      console.error(`${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`)
      process.exitCode = 1
    }
    for (const context of browser.contexts()) await context.close()
  }
} finally {
  await browser.close()
}
