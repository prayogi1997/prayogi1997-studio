import { execFileSync, spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import ffmpegPath from 'ffmpeg-static'
import type { VideoSettings } from '../src/lib/video.ts'
import { openWith, speechBubble } from './helpers.ts'

const ffmpeg = ffmpegPath!

async function render(page: Page, code: string, settings: Partial<VideoSettings> = {}) {
  await openWith(page, code, { duration: 1, ...settings })
  return renderAndDownload(page)
}

async function renderAndDownload(page: Page) {
  await page.getByRole('button', { name: 'Render video' }).click()
  await expect(page.getByRole('button', { name: 'Rendering…' })).toBeVisible()
  await expect(page.getByText(/Your video is ready|could not be rendered/)).toBeVisible({
    timeout: 50_000,
  })
  await expect(page.getByText('Your video is ready')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download' })).toBeEnabled()
  // Not by clicking Download: a download manager on this computer may take over the file.
  const response = await page.request.get('/api/render/file')
  const name = response.headers()['content-disposition'].match(/^attachment; filename="(.+)"$/)![1]
  const file = test.info().outputPath(name)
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
  const file = await renderAndDownload(page)
  expect(file).toBeTruthy()
  // Halfway: nothing in the corner, the dark button in the middle.
  expect(pixel(file, 15, 40, 40)[3]).toBe(0)
  expectColor(pixel(file, 15, 960, 455), [31, 42, 68, 255])
})
