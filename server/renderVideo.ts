import { type ChildProcess, spawn } from 'node:child_process'
import ffmpegPath from 'ffmpeg-static'
import { type Browser, type BrowserServer, chromium, type Page } from 'playwright-core'
import type { RenderRequest } from '../src/lib/renderJob'
import { getDimensions, type VideoSettings } from '../src/lib/video'

// Never leaves this computer: the request is answered by page.route() below.
const PAGE_URL = 'http://render.localhost/'
const FRAME_TIMEOUT_MS = 60_000
const PAGES = 2

interface RenderOptions extends RenderRequest {
  outputPath: string
  signal: AbortSignal
  onFrame: (framesDone: number) => void
  onCodeError: (message: string) => void
}

declare global {
  interface Window {
    __renderEpoch: number
    __renderReady: Promise<void>
    __renderErrors: string[]
    __renderFrame: (frame: number, fps: number, total: number) => Promise<void>
  }
}

/** Runs in the page before any other script. Talks to previewRuntime.js. */
function installBridge(epoch: number) {
  let onReady: () => void
  let onShown: () => void
  window.__renderEpoch = epoch
  window.__renderErrors = []
  window.__renderReady = new Promise((resolve) => (onReady = resolve))
  window.addEventListener('message', ({ data }) => {
    if (data?.source !== 'preview') return
    if (data.type === 'ready') onReady()
    if (data.type === 'shown') onShown()
    if (data.type === 'error') window.__renderErrors.push(String(data.message))
  })
  window.__renderFrame = async (frame, fps, total) => {
    await new Promise<void>((resolve) => {
      onShown = resolve
      window.postMessage({ type: 'seek', frame, fps, total }, '*')
    })
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})))
  }
}

function withTimeout<T>(work: Promise<T>) {
  let timer: NodeJS.Timeout
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Your code stopped responding. Check it for endless loops.')),
      FRAME_TIMEOUT_MS,
    )
  })
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

async function launchBrowser() {
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launchServer({ channel })
    } catch {
      // Not installed. Try the next one.
    }
  }
  throw new Error('Google Chrome or Microsoft Edge is needed to render, but neither could start.')
}

function encoderArgs({ format, fps, background }: VideoSettings, outputPath: string) {
  const isTransparent = background === 'transparent'
  const codec =
    format === 'mp4'
      ? ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-movflags', '+faststart']
      : ['-c:v', 'libvpx-vp9', '-crf', '20', '-b:v', '0', '-row-mt', '1', '-cpu-used', '4']
  return [
    ...['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png'],
    ...['-framerate', String(fps), '-i', 'pipe:0'],
    // Without these, players may show slightly different colors than the browser.
    ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv'],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    ...codec,
    ...['-pix_fmt', isTransparent ? 'yuva420p' : 'yuv420p'],
    ...(isTransparent ? ['-auto-alt-ref', '0'] : []),
    outputPath,
  ]
}

function startEncoder(settings: VideoSettings, outputPath: string) {
  if (!ffmpegPath) throw new Error('FFmpeg is not available for this computer.')
  const process = spawn(ffmpegPath, encoderArgs(settings, outputPath), {
    stdio: ['pipe', 'ignore', 'pipe'],
    windowsHide: true,
  })
  let log = ''
  process.stderr.on('data', (chunk) => (log = (log + chunk).slice(-2000)))
  process.stdin.on('error', () => {}) // reported through `finished`
  const finished = new Promise<void>((resolve, reject) => {
    process.on('error', reject)
    process.on('close', (exitCode) =>
      exitCode === 0
        ? resolve()
        : reject(new Error(`FFmpeg could not write the video. ${log.trim()}`)),
    )
  })
  finished.catch(() => {}) // may fail before anyone waits for it

  const write = (image: Buffer) =>
    new Promise<void>((resolve, reject) => {
      finished.catch(reject)
      process.stdin.write(image, (error) => (error ? undefined : resolve()))
    })
  return { process, write, finished }
}

async function openPage(browser: Browser, { html, settings }: RenderRequest, epoch: number) {
  // Laid out at 1080p like the preview. 4K doubles the pixel density.
  const viewport = getDimensions('1080p', settings.aspectRatio)
  const scale = getDimensions(settings.resolution, settings.aspectRatio).width / viewport.width
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale })
  const page = await context.newPage()
  await page.route(PAGE_URL, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      // Same restrictions as the preview's sandboxed iframe.
      headers: { 'content-security-policy': 'sandbox allow-scripts' },
      body: html,
    }),
  )
  await page.addInitScript(installBridge, epoch)
  await page.goto(PAGE_URL, { waitUntil: 'commit' })
  await withTimeout(page.evaluate(() => window.__renderReady))

  const devtools = await context.newCDPSession(page)
  if (settings.background === 'transparent') {
    await devtools.send('Emulation.setDefaultBackgroundColorOverride', {
      color: { r: 0, g: 0, b: 0, a: 0 },
    })
  }
  const capture = async (frame: number, total: number) => {
    await page.evaluate(
      ([frame, fps, total]) => window.__renderFrame(frame, fps, total),
      [frame, settings.fps, total] as const,
    )
    const { data } = await devtools.send('Page.captureScreenshot', {
      format: 'png',
      optimizeForSpeed: true,
      // Screenshots ignore deviceScaleFactor unless the clip asks for it too.
      clip: { x: 0, y: 0, ...viewport, scale },
    })
    return Buffer.from(data, 'base64')
  }
  return { page, capture }
}

const readErrors = (page: Page) => page.evaluate(() => window.__renderErrors[0])

/** Draw every frame in a hidden browser and encode them into one video file. */
export async function renderVideo(options: RenderOptions) {
  const { settings, outputPath, signal, onFrame, onCodeError } = options
  const total = settings.duration * settings.fps
  let server: BrowserServer | undefined
  let encoder: { process: ChildProcess } | undefined

  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  aborted.catch(() => {})

  async function run() {
    server = await launchBrowser()
    signal.throwIfAborted()
    const browser = await chromium.connect(server.wsEndpoint())
    const epoch = Date.now()
    const pages = await Promise.all(
      Array.from({ length: Math.min(PAGES, total) }, () => openPage(browser, options, epoch)),
    )
    const { write, finished, process } = startEncoder(settings, outputPath)
    encoder = { process }

    // Pages take turns: page 1 draws frames 0, 2, 4... and page 2 draws 1, 3, 5...
    // Each waits for the frame before its own, so the video stays in order.
    const written: Promise<void>[] = []
    let markWritten: (() => void)[] = []
    for (let frame = 0; frame < total; frame++) {
      written.push(new Promise((resolve) => markWritten.push(resolve)))
    }
    await Promise.all(
      pages.map(async ({ capture }, index) => {
        for (let frame = index; frame < total; frame += pages.length) {
          const image = await withTimeout(capture(frame, total))
          if (frame > 0) await written[frame - 1]
          await write(image)
          markWritten[frame]()
          onFrame(frame + 1)
        }
      }),
    )
    markWritten = []
    const codeError = await readErrors(pages[0].page)
    if (codeError) onCodeError(codeError)
    process.stdin.end()
    await finished
  }

  try {
    await Promise.race([run(), aborted])
  } finally {
    // kill() also works when the page is stuck in an endless loop. close() would hang.
    encoder?.process.kill()
    await server?.kill()
  }
}
