import { execFileSync, spawnSync } from 'node:child_process'
import { statSync, writeFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import ffmpegPath from 'ffmpeg-static'
import type { VideoSettings } from '../src/lib/video.ts'
import { defaults, FAST, LOGO, openWith, speechBubble } from './helpers.ts'

const ffmpeg = ffmpegPath!

// Videos stay in the queue until they are removed, so do not leave them for the next test.
test.afterEach(async ({ request, baseURL }) => {
  for (const { id } of await (await request.get('/api/render')).json()) {
    await request.delete(`/api/render/${id}`, { headers: { origin: baseURL! } })
  }
})

async function render(page: Page, code: string, settings: Partial<VideoSettings> = {}) {
  await openWith(page, code, { duration: 1, ...settings })
  return renderAndDownload(page)
}

async function renderAndDownload(page: Page, name?: string) {
  await page.getByRole('button', { name: 'Render video' }).click()
  await expect(page.getByRole('button', { name: 'Add to queue' })).toBeVisible()
  await expect(page.getByText(/Your video is ready|could not be rendered/)).toBeVisible({
    timeout: 50_000,
  })
  await expect(page.getByText('Your video is ready')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download' })).toBeEnabled()
  return downloadFirst(page, name)
}

async function downloadFirst(page: Page, name = 'Untitled video') {
  const url = await page.getByRole('link', { name: `Download ${name}` }).getAttribute('href')
  // Not by clicking Download: a download manager on this computer may take over the file.
  const response = await page.request.get(url!)
  const fileName = response.headers()['content-disposition'].match(/^attachment; filename="(.+)"$/)![1]
  const file = test.info().outputPath(fileName)
  writeFileSync(file, await response.body())
  return file
}

/** Red, green, blue and alpha of one pixel. */
function pixel(file: string, frame: number, x: number, y: number) {
  const filter = `select=eq(n\\,${frame}),format=rgba,crop=2:2:${x}:${y}`
  const args = ['-loglevel', 'error', '-i', file, '-vf', filter]
  const output = execFileSync(ffmpeg, [...args, '-frames:v', '1', '-f', 'rawvideo', '-'])
  return [...output.subarray(0, 4)]
}

function expectColor(actual: number[], expected: number[]) {
  expected.forEach((value, i) => expect(Math.abs(actual[i] - value)).toBeLessThanOrEqual(6))
}

const describe = (file: string) => spawnSync(ffmpeg, ['-hide_banner', '-i', file]).stderr.toString()

test('renders a draw() script to MP4', async ({ page }) => {
  const file = await render(page, speechBubble)
  expect(describe(file)).toMatch(/Duration: 00:00:01\.00[\s\S]*h264[\s\S]*1920x1080[\s\S]*30 fps/)
  expectColor(pixel(file, 15, 20, 20), [0, 177, 64])
})

test('keeps every frame of a JavaScript animation, in order', async ({ page }) => {
  const file = await render(
    page,
    '<canvas id="c" width="1920" height="1080"></canvas><script>let n=0;const x=c.getContext("2d");(function f(){x.fillStyle=`rgb(${n*5} ${n*5} ${n*5})`;x.fillRect(0,0,1920,1080);n++;requestAnimationFrame(f)})()</script>',
  )
  // The script draws once while loading, so frame 0 shows shade 1.
  for (const frame of [0, 1, 14, 29]) {
    const shade = (frame + 1) * 5
    expectColor(pixel(file, frame, 900, 500), [shade, shade, shade])
  }
})

test('renders at the chosen speed', async ({ page }) => {
  const file = await render(page, FAST)
  for (const frame of [0, 15, 29]) {
    const shade = Math.round((frame / 30) * 200)
    expectColor(pixel(file, frame, 900, 500), [shade, shade, shade])
  }
})

test('an SVG in layers renders with real transparency', async ({ page }) => {
  await openWith(page, '')
  await page.getByRole('tab', { name: 'Layers' }).click()
  await page.getByLabel('SVG file').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(LOGO) })
  await page.getByRole('button', { name: 'None' }).click()
  await page.getByRole('radio', { name: 'Transparent' }).check()
  await page.getByLabel(/Custom duration/).fill('2')
  const file = await renderAndDownload(page, 'logo')
  expect(pixel(file, 0, 700, 300)[3]).toBe(0)
  expectColor(pixel(file, 55, 700, 300), [11, 158, 134, 255])
  expect(pixel(file, 55, 960, 810)[3]).toBe(0) // the hole of the ring
})

test('renders WebGL', async ({ page }) => {
  const file = await render(
    page,
    '<canvas id="c" width="1920" height="1080"></canvas><script>const g=c.getContext("webgl");requestAnimationFrame(function f(t){g.clearColor(t/1000,0,1,1);g.clear(g.COLOR_BUFFER_BIT);requestAnimationFrame(f)})</script>',
  )
  expectColor(pixel(file, 0, 900, 500), [0, 0, 255])
  expectColor(pixel(file, 15, 900, 500), [128, 0, 255])
})

test('renders transparent MOV', async ({ page }) => {
  const file = await render(
    page,
    '<div style="width:200px;height:200px;background:red"></div>',
    { background: 'transparent', format: 'mov' },
  )
  expect(describe(file)).toMatch(/png[\s\S]*rgba/)
  expect(pixel(file, 5, 900, 900)[3]).toBe(0)
  expectColor(pixel(file, 5, 50, 50), [255, 0, 0, 255])
})

test('renders ProRes MOV', async ({ page }) => {
  const file = await render(page, '<style>html{background:rgb(0 177 64)}</style>', { format: 'mov' })
  expect(describe(file)).toMatch(/prores \(HQ\)[\s\S]*yuv422p10le[\s\S]*1920x1080[\s\S]*30 fps/)
  expectColor(pixel(file, 5, 900, 500), [0, 177, 64])
})

test('renders portrait 4K', async ({ page }) => {
  const file = await render(page, '<style>html{background:blue}</style>', {
    resolution: '4k',
    aspectRatio: '9:16',
  })
  expect(describe(file)).toContain('2160x3840')
  expectColor(pixel(file, 5, 2100, 3800), [0, 0, 255])
})

test('a render can be cancelled, even with an endless loop', async ({ page }) => {
  await openWith(page, '<script>while (true) {}</script>')
  await page.getByRole('button', { name: 'Render video' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Render video' })).toBeEnabled()
  await expect(page.getByRole('list', { name: 'Render queue' })).toBeHidden()
})

test('other websites cannot start a render', async ({ request }) => {
  const response = await request.post('/api/render', {
    headers: { origin: 'http://example.com' },
    data: {},
  })
  expect(response.status()).toBe(403)
})

test('a template renders with real transparency', async ({ page }) => {
  await openWith(page, '')
  await page.getByRole('button', { name: 'Templates' }).click()
  await page.getByRole('button', { name: 'Open Subscribe button' }).click()
  const duration = page.getByLabel(/Custom duration/)
  await duration.fill('1')
  await duration.press('Enter')
  const file = await renderAndDownload(page, 'Subscribe button')
  expect(file).toMatch(/subscribe-button-1920x1080-/)
  // Halfway: nothing in the corner, the dark button in the middle.
  expect(pixel(file, 15, 40, 40)[3]).toBe(0)
  expectColor(pixel(file, 15, 960, 455), [31, 42, 68, 255])
})

test('canvas code looks the same in 4K, only sharper', async ({ page }) => {
  const code = `function draw(ctx, time, w, h) {
    ctx.setTransform(1, 0, 0, 1, 100, 0)
    ctx.fillStyle = 'rgb(0 0 255)'
    ctx.fillRect(0, 0, 100, 100)
    ctx.resetTransform()
    ctx.shadowColor = 'rgb(255 0 0)'
    ctx.shadowOffsetX = 400
    ctx.fillRect(ctx.canvas.width / 2, h / 2, 100, 100)
  }`
  const file = await render(page, code, {
    resolution: '4k',
    background: 'transparent',
    format: 'mov',
  })
  expect(describe(file)).toContain('3840x2160')
  expect(pixel(file, 5, 190, 50)[3]).toBe(0)
  expectColor(pixel(file, 5, 390, 190), [0, 0, 255, 255])
  expectColor(pixel(file, 5, 2110, 1270), [0, 0, 255, 255])
  expectColor(pixel(file, 5, 2910, 1270), [255, 0, 0, 255])
})

for (const format of ['mp4', 'mov'] as const) {
  test(`film grain is subtle and keeps the color (${format})`, async ({ page }) => {
    const code = '<style>html{background:rgb(90 90 90)}</style>'
    const file = await render(page, code, { grain: 1, format })
    const args = ['-loglevel', 'error', '-i', file, '-vf', 'crop=400:400,format=gray']
    const gray = execFileSync(ffmpeg, [...args, '-frames:v', '1', '-f', 'rawvideo', '-'])
    const mean = gray.reduce((sum, value) => sum + value, 0) / gray.length
    const spread = Math.sqrt(gray.reduce((sum, value) => sum + (value - mean) ** 2, 0) / gray.length)
    expect(Math.abs(mean - 90)).toBeLessThan(2)
    expect(spread).toBeGreaterThan(0.5)
    expect(spread).toBeLessThan(2.5)
  })
}

test('saved videos render one after another, even when one fails', async ({ page }) => {
  await openWith(page, '')
  const save = async (name: string, code: string) => {
    await page.evaluate(
      async ([name, code, settings]) => {
        const db = await new Promise<IDBDatabase>((resolve) => {
          const open = indexedDB.open('html-to-video-motion', 1)
          open.onupgradeneeded = () => open.result.createObjectStore('projects', { keyPath: 'id' })
          open.onsuccess = () => resolve(open.result)
        })
        const change = db.transaction('projects', 'readwrite')
        // Saved before film grain existed.
        const { grain, ...old } = settings
        change.objectStore('projects').put({ id: name, name, code, settings: old, savedAt: Date.now() })
        await new Promise((resolve) => (change.oncomplete = resolve))
        db.close()
      },
      [name, code, { ...defaults, duration: 1 }] as const,
    )
  }
  await save('Video Biru', '<style>html{background:blue}</style>')
  await save('Macet', '<script>while (true) {}</script>')
  await save('Video Merah', '<style>html{background:red}</style>')

  await page.getByRole('button', { name: 'Templates' }).click()
  await page.getByLabel('Select all').check()
  await page.getByRole('button', { name: 'Render selected (3)' }).click()
  const rows = page.getByRole('list', { name: 'Render queue' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Video Merah') // the gallery shows the newest first
  await expect(rows.nth(1)).toContainText('Waiting')

  await expect(rows.nth(0)).toContainText('Your video is ready', { timeout: 20_000 })
  await expect(rows.nth(1).getByText('Rendering frame')).toBeVisible()
  await page.reload()
  await expect(rows.nth(2)).toContainText('Waiting')
  await rows.nth(1).getByRole('button', { name: 'Cancel Macet' }).click()
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1)).toContainText('Your video is ready', { timeout: 20_000 })

  const red = await downloadFirst(page, 'Video Merah')
  expect(red).toMatch(/video-merah-1920x1080-30fps-\w{4}\.mp4$/)
  expectColor(pixel(red, 5, 900, 500), [255, 0, 0])
  expectColor(pixel(await downloadFirst(page, 'Video Biru'), 5, 900, 500), [0, 0, 255])
  await page.getByRole('button', { name: 'Remove Video Merah from the list' }).click()
  await expect(rows).toHaveCount(1)
})

test('a failed video does not stop the queue, and a double click adds one video', async ({
  request,
  baseURL,
}) => {
  const add = (html: string) =>
    request.post('/api/render', {
      headers: { origin: baseURL! },
      data: { html, settings: { ...defaults, duration: 1 } },
    })
  const list = async () => (await request.get('/api/render')).json()
  // Without the app's runtime the page never becomes ready, or fails when it reloads itself.
  await add('<script>addEventListener("load",()=>postMessage({source:"preview",type:"ready"},"*"));onmessage=e=>{if(e.data.type==="seek")location.reload()}</script>')
  await add('<p>next')
  await add('<p>next')
  const jobs = await list()
  expect(jobs).toHaveLength(2)
  await expect.poll(async () => (await list())[0].status, { timeout: 20_000 }).toBe('failed')
  await expect.poll(async () => (await list())[1].status).toBe('rendering')
})

/** Noise in every frame: hard to compress, so it does not fit in a small file. */
const NOISE = `function draw(ctx, time, width, height) {
  let seed = Math.round(time * 1000) + 1
  for (let y = 0; y < height; y += 12) for (let x = 0; x < width; x += 12) {
    seed = (seed * 16807) % 2147483647
    ctx.fillStyle = 'hsl(' + (seed % 360) + ' 80% 50%)'
    ctx.fillRect(x, y, 12, 12)
  }
}`

test('keeps an MP4 below the size limit, and estimates the size', async ({ page }) => {
  await openWith(page, NOISE, { duration: 3 })
  await page.getByRole('button', { name: 'Estimate the file size' }).click()
  await expect(page.getByTestId('estimate')).toBeVisible({ timeout: 45_000 })
  const estimate = Number((await page.getByTestId('estimate').textContent())!.match(/([\d.]+) MB/)![1])
  expect(estimate).toBeGreaterThan(8)
  await page.getByLabel('Another limit in MB').fill('4')
  await expect(page.getByTestId('estimate')).toContainText('about 4.0 MB')
  const { size } = statSync(await renderAndDownload(page))
  expect(size).toBeLessThan(4e6)
  expect(size).toBeGreaterThan(2e6)
  await expect(page.getByText('Larger than your limit')).toHaveCount(0)
})

test('MOV with the full quality has an estimate but no limit', async ({ page }) => {
  await openWith(page, NOISE, { duration: 2, format: 'mov', maxSize: 25 })
  await expect(page.getByText('cannot be limited')).toBeVisible()
  await expect(page.getByLabel('Another limit in MB')).toHaveCount(0)
  await page.getByRole('button', { name: 'Estimate the file size' }).click()
  await expect(page.getByTestId('estimate')).toBeVisible({ timeout: 45_000 })
  const estimate = Number((await page.getByTestId('estimate').textContent())!.match(/([\d.]+) MB/)![1])
  const { size } = statSync(await renderAndDownload(page))
  expect(Math.abs(estimate / (size / 1e6) - 1)).toBeLessThan(0.25)
})
