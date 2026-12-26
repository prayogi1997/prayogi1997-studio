import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { devices, expect, type Page, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import ffmpegPath from 'ffmpeg-static'
import type { VideoSettings } from '../src/lib/video.ts'
import { defaults, FAST, LOGO, preview, speechBubble } from './helpers.ts'

// The website renders on the device itself. Here that is Chrome as a phone.
const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
// Emulated dense screens give isolated pages a wrong size, which real ones do not.
test.use({ ...phone, deviceScaleFactor: 1, baseURL: `http://localhost:${Number(process.env.TEST_PORT ?? 5199) + 1}` })
test.describe.configure({ timeout: 90_000 })

async function openWith(page: Page, code: string, settings: Partial<VideoSettings>) {
  const saved = { state: { code, settings: { ...defaults, ...settings } }, version: 2 }
  await page.addInitScript((value) => {
    if (location.port && !localStorage.getItem('html-to-video-motion')) {
      localStorage.setItem('html-to-video-motion', value)
    }
  }, JSON.stringify(saved))
  await page.goto('/#/motion')
}

const queue = (page: Page) => page.getByRole('list', { name: 'Render queue' })
const render = (page: Page) => page.getByRole('button', { name: /Render video|Add to queue/ }).tap()

async function download(page: Page) {
  const link = queue(page).getByRole('link', { name: 'Download' })
  await expect(link).toBeVisible({ timeout: 60_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), link.tap()])
  return { name: file.suggestedFilename(), path: await file.path() }
}

const ffmpeg = (...args: string[]) =>
  execFileSync(ffmpegPath!, ['-loglevel', 'error', ...args], { maxBuffer: 1e9 })

/** What FFmpeg says about the video, and how many frames it really holds. */
function describe(path: string) {
  let log = ''
  try {
    execFileSync(ffmpegPath!, ['-hide_banner', '-i', path], { stdio: 'pipe' })
  } catch (error) {
    log = String((error as { stderr: Buffer }).stderr)
  }
  const list = ffmpeg('-i', path, '-map', '0:v', '-f', 'framemd5', '-').toString()
  const hashes = list.split('\n').filter((line) => /^0,/.test(line)).map((line) => line.split(',').pop())
  return {
    codec: log.match(/Video: (\w+)/)?.[1],
    size: log.match(/, (\d+x\d+)/)?.[1],
    fps: Number(log.match(/([\d.]+) fps/)?.[1]),
    frames: hashes.length,
    different: new Set(hashes).size,
  }
}

/** Reads pixels (red, green, blue, alpha) of one frame. */
function readFrame(path: string, frame: number, width: number) {
  const pixels = ffmpeg(
    ...['-i', path, '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1'],
    ...['-pix_fmt', 'rgba', '-f', 'rawvideo', '-'],
  )
  return (x: number, y: number) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]
}

function expectColor(actual: number[], expected: number[], tolerance = 6) {
  const largest = Math.max(...expected.map((value, i) => Math.abs(value - actual[i])))
  expect(largest, `${actual} should be about ${expected}`).toBeLessThanOrEqual(tolerance)
}

test('a template becomes an MP4 on a green screen, without a render service', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(new URL(request.url()).pathname))
  await page.goto('/')
  await page.getByRole('link', { name: /Html to Video Motion/ }).tap()
  await page.getByRole('button', { name: 'Templates' }).tap()
  await page.getByRole('button', { name: 'Open Subscribe button' }).tap()
  await page.getByRole('tab', { name: 'Code' }).click()
  await expect(page.getByRole('textbox', { name: 'Code', exact: true })).toHaveValue(/draw/)
  await page.getByLabel(/Custom duration/).fill('2')
  await page.getByRole('radio', { name: '30', exact: true }).check()
  await render(page)
  const { name, path } = await download(page)
  expect(name).toMatch(/^subscribe-button-1920x1080-.*\.mp4$/)
  const { frames, fps, different, ...video } = describe(path)
  expect(video).toEqual({ codec: 'h264', size: '1920x1080' })
  expect(frames).toBe(2 * fps)
  expect(different).toBeGreaterThan(frames / 3)
  expectColor(readFrame(path, 0, 1920)(5, 5), [0, 177, 64])
  expect(requests.filter((path) => path.startsWith('/api'))).toEqual([])
})

test('a template keeps the chosen Transparent and MOV', async ({ page }) => {
  await openWith(page, '<h1>Halo</h1>', { background: 'transparent', format: 'mov', fps: 60 })
  await page.getByRole('button', { name: 'Templates' }).tap()
  await page.getByRole('button', { name: 'Open Lower third' }).tap()
  await expect(preview(page).locator('svg')).toContainText('Rani Prameswari')
  for (const name of ['Transparent', 'MOV']) await expect(page.getByRole('radio', { name })).toBeChecked()
  await page.getByRole('radio', { name: 'Solid' }).check()
  await page.getByRole('radio', { name: 'White' }).check()
  await page.getByRole('button', { name: 'Templates' }).tap()
  await page.getByRole('button', { name: 'Open Subscribe button' }).tap()
  await expect(preview(page).locator('svg')).toContainText('Subscribed')
  for (const name of ['Solid', 'MOV', 'White']) await expect(page.getByRole('radio', { name })).toBeChecked()
})

test('the phone renders at the chosen speed, too', async ({ page }) => {
  await openWith(page, FAST, { duration: 1 })
  await render(page)
  const { path } = await download(page)
  for (const frame of [0, 15, 29]) {
    const shade = Math.round((frame / 30) * 200)
    expectColor(readFrame(path, frame, 1920)(900, 500), [shade, shade, shade])
  }
})

test('the phone renders an SVG in layers', async ({ page }) => {
  await openWith(page, '', { duration: 1 })
  await page.getByRole('tab', { name: 'Layers' }).tap()
  await page.getByLabel('SVG file').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(LOGO) })
  await page.getByLabel('Animation of all layers').selectOption('Morph')
  await page.getByLabel(/Custom duration/).fill('2')
  await render(page)
  const { path } = await download(page)
  expectColor(readFrame(path, 0, 1920)(700, 300), [16, 42, 67])
  expectColor(readFrame(path, 55, 1920)(700, 300), [11, 158, 134])
})

const PAGE = `<!doctype html><html><head><style>
  :root { --mark: #2040c0 }
  body { background: #ffe0a0; margin: 0 }
  @keyframes move { to { transform: translateX(800px) } }
  @keyframes grow { from { width: 0 } to { width: 600px } }
  .box { position: absolute; top: 100px; left: 100px; width: 200px; height: 200px; background: #d02020; animation: move 1s linear both }
  .bar { position: absolute; top: 500px; left: 100px; height: 100px }
  .bar::before { content: ''; position: absolute; height: 100px; background: var(--mark); animation: grow 1s linear forwards }
  .late { position: absolute; bottom: 0; right: 0; width: 10vw; height: 10vh; background: #108040 }
</style></head><body><div class="box"></div><div class="bar"></div><div class="late"></div>
<canvas id="c" width="200" height="200" style="position:absolute;left:1200px;top:100px"></canvas>
<script>
  const gl = c.getContext('webgl')
  requestAnimationFrame(function draw() { gl.clearColor(1, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); requestAnimationFrame(draw) })
</script></body></html>`

test('an ordinary HTML page with CSS animations looks as in the preview', async ({ page }) => {
  await openWith(page, PAGE, { duration: 2 })
  await expect(preview(page).locator('.box')).toBeVisible()
  await render(page)
  const { path } = await download(page)
  expect(describe(path)).toMatchObject({ frames: 60, fps: 30 })
  const half = readFrame(path, 15, 1920)
  expectColor(half(10, 10), [255, 224, 160]) // background of the body
  expectColor(half(600, 200), [208, 32, 32]) // the box is halfway
  expectColor(half(300, 200), [255, 224, 160])
  expectColor(half(250, 550), [32, 64, 192]) // so is the bar, which is a ::before
  expectColor(half(500, 550), [255, 224, 160])
  expectColor(half(1900, 1060), [16, 128, 64]) // sizes in vw and vh
  expectColor(half(1300, 200), [255, 0, 255]) // a 3D canvas
  const end = readFrame(path, 50, 1920)
  expectColor(end(1000, 200), [208, 32, 32]) // animations keep their last value
  expectColor(end(650, 550), [32, 64, 192])
})

test('a transparent video is a MOV with transparency', async ({ page }) => {
  const code = `const draw = (ctx, time, w, h) => {
    ctx.fillStyle = 'rgba(255, 0, 0, 0.5)'; ctx.fillRect(0, 0, w / 2, h)
    ctx.fillStyle = '#0000ff'; ctx.fillRect(w / 2 + time * 400, 0, 100, 100) }`
  await openWith(page, code, { duration: 1, background: 'transparent', format: 'mov', aspectRatio: '9:16' })
  await render(page)
  const { name, path } = await download(page)
  expect(name).toMatch(/\.mov$/)
  expect(describe(path)).toEqual({ codec: 'png', size: '1080x1920', fps: 30, frames: 30, different: 30 })
  const at = readFrame(path, 15, 1080)
  expectColor(at(100, 900), [255, 0, 0, 128], 2)
  expectColor(at(790, 50), [0, 0, 255, 255], 2)
  expect(at(1000, 900)[3]).toBe(0)
})

test('4K is sharper, not only larger', async ({ page }) => {
  // Lines of one real pixel at 4K, which 1080p cannot show.
  const code = `const draw = (ctx, time, w, h) => { ctx.fillStyle = '#000'; for (let x = 0; x < 100; x++) ctx.fillRect(x, 0, .5, h) }`
  await openWith(page, code, { duration: 1, resolution: '4k', format: 'mov', background: 'transparent' })
  await render(page)
  const { path } = await download(page)
  expect(describe(path)).toMatchObject({ size: '3840x2160', frames: 30 })
  const at = readFrame(path, 5, 3840)
  expect([at(20, 50)[3], at(21, 50)[3], at(22, 50)[3]]).toEqual([255, 0, 255])
})

test('videos wait for each other, can be cancelled, and a failed one is explained', async ({ page }) => {
  await openWith(page, speechBubble, { duration: 60 })
  await render(page)
  await expect(queue(page)).toContainText('Rendering frame')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  const code = page.getByRole('textbox', { name: 'Code', exact: true })
  await page.getByLabel(/Custom duration/).fill('1')
  await code.fill('<img src="https://example.invalid/a.png" width="100" height="100"><p>x</p>')
  await page.route('**/a.png', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': 'https://other.example' }, // only for another site
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
    }),
  )
  await render(page)
  await code.fill('<h1>Halo</h1>')
  await render(page)
  await expect(queue(page).getByRole('listitem')).toHaveCount(3)
  await expect(queue(page)).toContainText('Waiting')
  await queue(page).getByRole('button', { name: /Cancel/ }).first().tap()
  await expect(queue(page).getByRole('alert')).toContainText('could not be loaded', { timeout: 30_000 })
  const { path } = await download(page)
  expect(describe(path)).toMatchObject({ frames: 30 })
})

test('pasting replaces the code, which can be undone, and everything fits the screen', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await openWith(page, '<h1>Lama</h1>', {})
  await page.evaluate(() => navigator.clipboard.writeText('<h1>Baru</h1>'))
  await page.getByRole('button', { name: 'Paste' }).tap()
  await expect(preview(page).locator('h1')).toHaveText('Baru')
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(preview(page).locator('h1')).toHaveText('Lama')
  for (const width of [360, 800]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

test('an error can be found in the text box of a phone', async ({ page }) => {
  await openWith(page, `<script>\n${'let a\n'.replace('let a', '//').repeat(80)}gone()\n</script>`, {})
  await expect(page.getByText('Error in your code, line 82:')).toBeVisible()
  await page.getByRole('button', { name: 'Show line' }).tap()
  const box = page.getByRole('textbox', { name: 'Code', exact: true })
  await expect(box).toBeFocused()
  const selected = await box.evaluate((area: HTMLTextAreaElement) => ({
    text: area.value.slice(area.selectionStart, area.selectionEnd),
    top: area.scrollTop,
  }))
  expect(selected.text).toBe('gone()')
  expect(selected.top).toBeGreaterThan(1000)
})

test('saved videos get a picture', async ({ page }) => {
  await openWith(page, '<body style="background:#d02020"><h1>Halo</h1>', {})
  await page.getByRole('button', { name: 'Templates' }).tap()
  await page.getByLabel('Name for the current code').fill('Halo')
  await page.getByRole('button', { name: 'Save', exact: true }).tap()
  const picture = page.getByRole('button', { name: 'Open Halo' }).locator('img')
  await expect(picture).toBeVisible({ timeout: 20_000 })
  const size = await picture.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])
  expect(size).toEqual([480, 270])
})

/** Where the dark pixels of a picture start and end, from left to right. */
function darkRange(path: string, frame: number, width: number, height: number) {
  const at = readFrame(path, frame, width)
  const columns = Array.from({ length: width }, (_, x) => x).filter((x) => at(x, height)[0] < 100)
  return [columns[0], columns[columns.length - 1]]
}

test('fonts of the app are used from the first frame, however the text is drawn', async ({ page }) => {
  const style = `font:400 400px "Bebas Neue"`
  const ways = {
    canvas: `function draw(ctx, time, w, h) { ctx.font = '400px "Bebas Neue"'; ctx.fillText('HHHH', 100, 500) }`,
    svg: `function draw(svg, w, h, frame, p) { svg.innerHTML = '<text x="100" y="500" style=\\'${style}\\'>HHHH</text>' }`,
    html: `<p style='position:absolute;margin:0;left:100px;top:100px;line-height:500px;${style};line-height:500px'>HHHH</p>`,
  }
  await openWith(page, '', { duration: 1 })
  for (const code of Object.values(ways)) {
    await page.getByRole('textbox', { name: 'Code', exact: true }).fill(code)
    await render(page)
    const { path } = await download(page)
    // Bebas Neue is narrow: other fonts would end after 1000.
    for (const frame of [0, 29]) {
      const [start, end] = darkRange(path, frame, 1920, 400)
      expect(start).toBeGreaterThan(100)
      expect(start).toBeLessThan(135)
      expect(end).toBeGreaterThan(690)
      expect(end).toBeLessThan(760)
    }
    await queue(page).getByRole('button', { name: /^Remove/ }).tap()
  }
})

test('a video is finished while the tab is in the background', async ({ page }) => {
  // Such a tab is never painted. Playwright cannot hide a tab for real.
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window)
    let hidden = false
    addEventListener('hide-tab', () => (hidden = true))
    if (parent !== window) hidden = true
    window.requestAnimationFrame = (callback) => (hidden ? 0 : frame(callback))
    Object.defineProperty(document, 'hidden', { get: () => hidden })
  })
  await openWith(page, speechBubble, { duration: 2, background: 'transparent', format: 'mov' })
  await page.evaluate(() => dispatchEvent(new Event('hide-tab')))
  await render(page)
  const { path } = await download(page)
  expect(describe(path).frames).toBe(60)
})

test('checks frames and packs a video on the device', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', ({ message }) => errors.push(message))
  await openWith(page, FAST, { duration: 1 })
  await page.getByRole('button', { name: 'Check', exact: true }).tap()
  await expect(page.getByRole('list', { name: 'Frames' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('list', { name: 'Results' })).toContainText('Jumps at the end')
  await page.getByRole('button', { name: 'Close' }).tap()
  await render(page)
  await expect(queue(page).getByRole('link', { name: 'Download' })).toBeVisible({ timeout: 60_000 })
  await page.getByRole('link', { name: 'Main menu' }).tap()
  await page.getByRole('link', { name: /Upload package/ }).tap()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download package (ZIP)' }).tap(),
  ])
  const files = unzipSync(readFileSync(await file.path()))
  expect(Object.keys(files)).toEqual(['Video/Untitled-video.mp4', 'adobe-stock.csv', 'shutterstock.csv'])
  expect(errors).toEqual([])
})

test('keeps a video on the device below the size limit, or says so', async ({ page }) => {
  const stripes = `function draw(ctx, time, w, h) {
    for (let i = 0; i < 40; i++) {
      const paint = ctx.createLinearGradient(0, 0, 0, h)
      paint.addColorStop(0, 'hsl(' + i * 37 + ' 70% 60%)')
      paint.addColorStop(1, 'hsl(' + i * 53 + ' 70% 30%)')
      ctx.fillStyle = paint
      ctx.fillRect(((i * 60 + time * 270) % 2400) - 200, (i * 13) % 400, 80, 700)
    }
  }`
  await openWith(page, stripes, { duration: 3 })
  await expect(page.getByTestId('estimate')).toContainText('at most about 9.4 MB')
  await page.getByLabel('Another limit in MB').fill('1')
  await expect(page.getByTestId('estimate')).toContainText('at most about 94')
  await render(page)
  const { size } = statSync((await download(page)).path)
  expect(size).toBeLessThan(1e6)
  expect(size).toBeGreaterThan(2e5)
  await expect(page.getByText('Larger than your limit')).toHaveCount(0)
})

test('says when a video could not be made small enough', async ({ page }) => {
  // Random dots do not fit, even with the lowest quality.
  const noise = `function draw(ctx, time, w, h) {
    let seed = Math.round(time * 1000) + 1
    for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) {
      seed = (seed * 16807) % 2147483647
      ctx.fillStyle = 'hsl(' + (seed % 360) + ' 80% 50%)'
      ctx.fillRect(x, y, 12, 12)
    }
  }`
  await openWith(page, noise, { duration: 1, maxSize: 1 })
  await render(page)
  await expect(page.getByText('Larger than your limit of 1 MB')).toBeVisible({ timeout: 60_000 })
})
