import { type ChildProcess, spawn } from 'node:child_process'
import ffmpegPath from 'ffmpeg-static'
import { type Browser, type BrowserServer, chromium, type Page } from 'playwright-core'
import type { RenderRequest } from '../src/lib/renderJob.ts'
import { getLimitBitrate } from '../src/lib/fileSize.ts'
import { getDimensions, type VideoSettings } from '../src/lib/video.ts'

// Never leaves this computer: the request is answered by page.route() below.
const PAGE_URL = 'http://render.localhost/'
const FRAME_TIMEOUT_MS = 60_000
const CAPTURE_ATTEMPTS = 4
// Per grain level. H.264 smooths anything below 3 away again.
const GRAIN_STRENGTH = [0, 3, 4, 6]
const OUT_OF_MEMORY =
  'This computer ran out of memory. Close other programs and try again, or choose 1080p.'

interface RenderOptions extends RenderRequest {
  outputPath: string
  signal: AbortSignal
  onFrame: (framesDone: number) => void
  onCodeError: (message: string) => void
  /** Only these frames, to try something. Otherwise all. */
  part?: { start: number; count: number }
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

// FFmpeg's defaults buffer dozens of frames, which takes 3 GB at 4K. These limits
// keep it near 1 GB, and are faster because the computer does not start swapping.
function encoderArgs(settings: VideoSettings, outputPath: string) {
  const { format, fps, background, resolution, grain, maxSize } = settings
  // Quality comes first, and only what would not fit gets less. The buffer holds one more second.
  const bitrate = String(Math.floor(getLimitBitrate(settings, 1)))
  const isTransparent = background === 'transparent'
  const h264 = [
    ...['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-rc-lookahead', '10'],
    ...(maxSize ? ['-maxrate', bitrate, '-bufsize', bitrate] : []),
    ...(resolution === '4k' ? ['-x264-params', 'sliced-threads=1'] : []),
    ...['-movflags', '+faststart'],
  ]
  // Both MOV codecs are on the lists of accepted files of Shutterstock and Adobe Stock.
  // Shutterstock asks for PNG when there is an alpha channel.
  const prores = ['-c:v', 'prores_ks', '-profile:v', 'hq', '-vendor', 'apl0']
  const png = ['-c:v', 'png', '-pred', 'up', '-pix_fmt', 'rgba']
  // Without these, players may show slightly different colors than the browser.
  const filters = ['scale=out_color_matrix=bt709:out_range=tv']
  // Different on every frame, and only in the brightness. The filter works on 8-bit video.
  if (grain > 0) {
    filters.push(`format=${format === 'mp4' ? 'yuv420p' : 'yuv422p'}`)
    filters.push(`noise=c0s=${GRAIN_STRENGTH[grain]}:c0f=t`)
  }
  const toVideoColors = [
    ...['-vf', filters.join(','), '-filter_threads', '2'],
    ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    ...['-pix_fmt', format === 'mp4' ? 'yuv420p' : 'yuv422p10le'],
  ]
  return [
    ...['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-threads', '1'],
    ...['-framerate', String(fps), '-i', 'pipe:0'],
    ...(isTransparent ? png : [...toVideoColors, ...(format === 'mp4' ? h264 : prores)]),
    ...['-threads', '4', outputPath],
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
        : reject(
            new Error(
              /malloc|cannot allocate/i.test(log)
                ? OUT_OF_MEMORY
                : `FFmpeg could not write the video. ${log.trim()}`,
            ),
          ),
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

async function openPage(
  browser: Browser,
  { html, settings }: RenderRequest,
  epoch: number,
  outputWidth = getDimensions(settings.resolution, settings.aspectRatio).width,
) {
  // Laid out at 1080p like the preview. 4K doubles the pixel density.
  const viewport = getDimensions('1080p', settings.aspectRatio)
  const scale = outputWidth / viewport.width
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
    // Chrome sometimes refuses a screenshot while memory is short. The frame stays
    // on screen, so asking again after a moment gives the same picture.
    for (let attempt = 1; ; attempt++) {
      try {
        const { data } = await devtools.send('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: true,
          // Screenshots ignore deviceScaleFactor unless the clip asks for it too.
          clip: { x: 0, y: 0, ...viewport, scale },
        })
        return Buffer.from(data, 'base64')
      } catch (error) {
        if (!String(error).includes('Unable to capture')) throw error
        if (attempt === CAPTURE_ATTEMPTS) throw new Error(OUT_OF_MEMORY)
        await new Promise((resolve) => setTimeout(resolve, attempt * 500))
      }
    }
  }
  return { page, capture }
}

const readErrors = (page: Page) => page.evaluate(() => window.__renderErrors[0])

/** PNG pictures of some frames. */
export async function renderStills(request: RenderRequest, frames: number[], width: number) {
  const { fps, duration } = request.settings
  const server = await launchBrowser()
  try {
    const browser = await chromium.connect(server.wsEndpoint())
    const { capture } = await openPage(browser, request, Date.now(), width)
    const stills: Buffer[] = []
    for (const frame of frames) stills.push(await withTimeout(capture(frame, duration * fps)))
    return stills
  } finally {
    await server.kill()
  }
}

/** Draw every frame in a hidden browser and encode them into one video file. */
export async function renderVideo(options: RenderOptions) {
  const { settings, outputPath, signal, onFrame, onCodeError } = options
  const whole = settings.duration * settings.fps
  const { start, count: total } = options.part ?? { start: 0, count: whole }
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
    // A second page speeds up 1080p. At 4K it only costs memory.
    const pageCount = settings.resolution === '4k' ? 1 : 2
    const pages = await Promise.all(
      Array.from({ length: Math.min(pageCount, total) }, () =>
        openPage(browser, options, epoch),
      ),
    )
    const { write, finished, process: ffmpeg } = startEncoder(settings, outputPath)
    encoder = { process: ffmpeg }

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
          const image = await withTimeout(capture(start + frame, whole))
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
    ffmpeg.stdin.end()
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
