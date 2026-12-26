import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import type { VideoSettings } from '../src/lib/video.ts'

export const speechBubble = readFileSync(
  new URL('./fixtures/speech-bubble.js', import.meta.url),
  'utf8',
).replace(/\r\n/g, '\n')

/** Twice as fast, so frame 15 of 30 shows second 1 and has shade 100. */
export const FAST = `// KECEPATAN: 2 (durasi asli 2 detik)
function draw(ctx, time, width, height) {
  const shade = Math.round(time * 100)
  ctx.fillStyle = \`rgb(\${shade} \${shade} \${shade})\`
  ctx.fillRect(0, 0, width, height)
}`

export const defaults: VideoSettings = {
  duration: 10,
  aspectRatio: '16:9',
  resolution: '1080p',
  fps: 30,
  background: 'solid',
  format: 'mp4',
  grain: 0,
}

/** Open the app with this code and these settings already saved. */
export async function openWith(page: Page, code: string, settings: Partial<VideoSettings> = {}) {
  const saved = { state: { code, settings: { ...defaults, ...settings } }, version: 2 }
  await page.addInitScript((value) => {
    if (location.port && !localStorage.getItem('html-to-video-motion')) {
      localStorage.setItem('html-to-video-motion', value)
    }
  }, JSON.stringify(saved))
  await page.goto('/#/motion')
  // The app loads in parts, and starts to play when it is ready.
  if (code.trim()) {
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  }
}

export const preview = (page: Page) => page.frameLocator('iframe[title="Animation preview"]')

/** Pause and move the playhead to a frame. */
export async function showFrame(page: Page, frame: number) {
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  if (await pause.isVisible()) await pause.click()
  await page.getByRole('slider', { name: 'Timeline' }).fill(String(frame))
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
}
