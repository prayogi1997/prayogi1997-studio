import {
  BufferTarget,
  CanvasSource,
  canEncodeVideo,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  StreamTarget,
} from 'mediabunny'
import { buildPreviewDocument } from '../lib/previewDocument'
import { getDimensions, type VideoSettings } from '../lib/video'
import captureFrame from './captureFrame.js?raw'
import { makePngMovie } from './pngMovie'
import type { PngRequest, PngResponse } from './pngWorker'
import { createVideoFile } from './videoFile'

export interface DeviceRender {
  code: string
  settings: VideoSettings
  signal: AbortSignal
  onFrame: (framesDone: number) => void
  onCodeError: (message: string) => void
}

export interface DeviceVideo {
  file: Blob
  /** Deletes the file from the storage of the browser. */
  remove: () => void
}

const MAX_WAIT = 30_000
/** Brightness of the film grain, as in the app for computers. */
const GRAIN_STRENGTH = [0, 3, 4, 6]
const GRAIN_SIZE = 512
/** PNG pictures that may wait to be made. */
const MAX_WAITING = 4
const PNG_WORKERS = 2

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === 'object' && data !== null

/** Loads the user's code in a hidden page, and takes pictures of it. */
async function openPage({ code, settings, signal, onCodeError }: DeviceRender) {
  const layout = getDimensions('1080p', settings.aspectRatio)
  const output = getDimensions(settings.resolution, settings.aspectRatio)
  const script = captureFrame.replace('__DENSITY__', String(output.width / layout.width))
  const frame = document.createElement('iframe')
  frame.title = 'Video being rendered'
  frame.sandbox.add('allow-scripts')
  frame.tabIndex = -1
  frame.ariaHidden = 'true'
  // Browsers stop pages that are out of view, so it lies in a corner, small and see-through.
  frame.style.cssText =
    `position:fixed;top:0;left:0;z-index:-1;border:0;max-width:none;opacity:.01;pointer-events:none;` +
    `width:${layout.width}px;height:${layout.height}px;transform:scale(.1);transform-origin:0 0;color-scheme:light`
  frame.srcdoc = buildPreviewDocument(code).replace(
    '</head>',
    () => `<script>${script}</script></head>`,
  )

  let onMessage: ((data: Record<string, unknown>) => void) | null = null
  const listen = ({ source, data }: MessageEvent) => {
    if (source !== frame.contentWindow || !isObject(data)) return
    if (data.source === 'preview' && data.type === 'error') onCodeError(String(data.message))
    else onMessage?.(data)
  }
  addEventListener('message', listen)

  /** Waits for a message from the page that `read` accepts. */
  const waitFor = <T>(read: (data: Record<string, unknown>) => T | undefined) =>
    new Promise<T>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>
      const startTimer = () => {
        clearTimeout(timer)
        // The browser pauses the animation while another app or tab is open.
        if (document.hidden) return
        timer = setTimeout(
          () => fail(new Error('Your code stopped responding. Check it for endless loops.')),
          MAX_WAIT,
        )
      }
      const stop = () => {
        clearTimeout(timer)
        onMessage = null
        signal.removeEventListener('abort', cancel)
        document.removeEventListener('visibilitychange', startTimer)
      }
      const fail = (error: unknown) => {
        stop()
        reject(error)
      }
      const cancel = () => fail(signal.reason)
      onMessage = (data) => {
        if (data.source === 'capture' && data.error) return fail(new Error(String(data.error)))
        const value = read(data)
        if (value === undefined) return
        stop()
        resolve(value)
      }
      signal.addEventListener('abort', cancel)
      document.addEventListener('visibilitychange', startTimer)
      startTimer()
      if (signal.aborted) cancel()
    })

  const close = () => {
    removeEventListener('message', listen)
    frame.remove()
  }
  const send = (message: object) => frame.contentWindow!.postMessage(message, '*')
  const total = settings.duration * settings.fps

  const ready = waitFor((data) => (data.type === 'ready' ? true : undefined))
  document.body.append(frame)
  try {
    await ready
  } catch (error) {
    close()
    throw error
  }
  return {
    close,
    capture: async (index: number) => {
      const shown = waitFor((data) =>
        data.type === 'shown' && data.message === index ? true : undefined,
      )
      send({ type: 'seek', frame: index, fps: settings.fps, total })
      await shown
      const captured = waitFor((data) =>
        data.bitmap instanceof ImageBitmap ? data.bitmap : undefined,
      )
      send({ type: 'capture' })
      return captured
    },
  }
}

/** Draws film grain that is different on every frame, and only in the brightness. */
function makeGrain(strength: number) {
  const tile = new OffscreenCanvas(GRAIN_SIZE, GRAIN_SIZE)
  const ctx = tile.getContext('2d')!
  const image = ctx.createImageData(GRAIN_SIZE, GRAIN_SIZE)
  for (let i = 0; i < image.data.length; i += 4) {
    const noise = (Math.random() * 2 - 1) * strength
    image.data.fill(noise < 0 ? 0 : 255, i, i + 3)
    // Half transparent white or black changes a middle gray by half as much.
    image.data[i + 3] = Math.round(Math.abs(noise) * 2)
  }
  ctx.putImageData(image, 0, 0)
  return (target: OffscreenCanvasRenderingContext2D, width: number, height: number) => {
    const [left, top] = [0, 0].map(() => -Math.floor(Math.random() * GRAIN_SIZE))
    for (let y = top; y < height; y += GRAIN_SIZE) {
      for (let x = left; x < width; x += GRAIN_SIZE) target.drawImage(tile, x, y)
    }
  }
}

/** Makes the video with the encoder of the browser. Nothing leaves the device. */
export async function renderOnDevice(render: DeviceRender): Promise<DeviceVideo> {
  if (typeof OffscreenCanvas === 'undefined') {
    throw new Error('This browser is too old to make videos. Update it, or use Chrome.')
  }
  const { settings, signal } = render
  return settings.background === 'transparent'
    ? renderTransparent(render)
    : renderSolid(render, signal)
}

/** Makes PNG files in workers that take turns. */
function openPngMaker(width: number, height: number) {
  const workers = Array.from({ length: PNG_WORKERS }, () => {
    const worker = new Worker(new URL('./pngWorker.ts', import.meta.url), { type: 'module' })
    const waiting: { resolve: (file: Blob) => void; reject: (error: Error) => void }[] = []
    let failure: Error | undefined
    worker.onmessage = ({ data }: MessageEvent<PngResponse>) => {
      if ('file' in data) waiting.shift()?.resolve(data.file)
      else waiting.shift()?.reject(new Error(data.error))
    }
    worker.onerror = () => {
      failure = new Error('This device could not make the pictures of the video.')
      for (const { reject } of waiting.splice(0)) reject(failure)
    }
    const make = (bitmap: ImageBitmap) => {
      const file = new Promise<Blob>((resolve, reject) => {
        if (failure) return reject(failure)
        waiting.push({ resolve, reject })
        worker.postMessage({ bitmap, width, height } satisfies PngRequest, [bitmap])
      })
      file.catch(() => {}) // reported when the video is put together
      return file
    }
    return { make, close: () => worker.terminate() }
  })
  return {
    make: (bitmap: ImageBitmap, index: number) => workers[index % PNG_WORKERS].make(bitmap),
    close: () => workers.forEach((worker) => worker.close()),
  }
}

async function renderTransparent(render: DeviceRender): Promise<DeviceVideo> {
  const { fps, duration, resolution, aspectRatio } = render.settings
  const { width, height } = getDimensions(resolution, aspectRatio)
  const page = await openPage(render)
  const maker = openPngMaker(width, height)
  const pictures: Promise<Blob>[] = []
  try {
    for (let i = 0; i < duration * fps; i++) {
      pictures.push(maker.make(await page.capture(i), i))
      if (i >= MAX_WAITING) await pictures[i - MAX_WAITING]
      render.onFrame(i + 1)
    }
    return { file: makePngMovie(await Promise.all(pictures), width, height, fps), remove: () => {} }
  } finally {
    maker.close()
    page.close()
  }
}

async function renderSolid(render: DeviceRender, signal: AbortSignal): Promise<DeviceVideo> {
  const { fps, duration, resolution, aspectRatio, format, grain, backdrop } = render.settings
  const { width, height } = getDimensions(resolution, aspectRatio)
  // About as much as stock sites expect: 25 Mbit/s for 1080p at 30 frames per second.
  const bitrate = Math.round((width * height * fps * 25e6) / (1920 * 1080 * 30))
  if (
    typeof VideoEncoder === 'undefined' ||
    !(await canEncodeVideo('avc', { width, height, bitrate }))
  ) {
    throw new Error(
      resolution === '4k'
        ? 'This device cannot make 4K videos. Choose 1080p.'
        : 'This browser cannot make videos. Update it, or use Chrome.',
    )
  }
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })!
  const addGrain = grain > 0 ? makeGrain(GRAIN_STRENGTH[grain]) : null
  const total = duration * fps

  const stored = await createVideoFile()
  const buffer = new BufferTarget()
  const Format = format === 'mov' ? MovOutputFormat : Mp4OutputFormat
  const output = new Output({
    format: new Format({ fastStart: stored ? 'reserve' : 'in-memory' }),
    target: stored ? new StreamTarget(stored.writable, { chunked: true }) : buffer,
  })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 1 })
  output.addVideoTrack(source, { frameRate: fps, maximumPacketCount: total + 8 })

  let page: Awaited<ReturnType<typeof openPage>> | undefined
  try {
    page = await openPage(render)
    await output.start()
    for (let i = 0; i < total; i++) {
      const bitmap = await page.capture(i)
      ctx.fillStyle = backdrop ?? '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(bitmap, 0, 0, width, height)
      bitmap.close()
      addGrain?.(ctx, width, height)
      await source.add(i / fps, 1 / fps)
      signal.throwIfAborted()
      render.onFrame(i + 1)
    }
    await output.finalize()
  } catch (error) {
    await output.cancel().catch(() => {})
    await stored?.remove()
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new Error('This device has too little free storage for the video.')
    }
    throw error
  } finally {
    page?.close()
  }
  const type = format === 'mov' ? 'video/quicktime' : 'video/mp4'
  const file = stored ? await stored.read() : new Blob([buffer.buffer!])
  // Keeps pointing at the stored file, but with the right type.
  return { file: file.slice(0, file.size, type), remove: () => void stored?.remove() }
}

/** PNG pictures of some frames, made smaller to `width`. */
export async function captureStills(code: string, settings: VideoSettings, frames: number[], width: number) {
  const signal = AbortSignal.timeout(MAX_WAIT * 2)
  const page = await openPage({ code, settings, signal, onFrame() {}, onCodeError() {} })
  try {
    const stills: Blob[] = []
    for (const frame of frames) {
      const bitmap = await page.capture(frame)
      const canvas = new OffscreenCanvas(width, Math.round((width * bitmap.height) / bitmap.width))
      const ctx = canvas.getContext('2d')!
      if (settings.background === 'solid') {
        ctx.fillStyle = settings.backdrop ?? '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      stills.push(await canvas.convertToBlob({ type: 'image/png' }))
    }
    return stills
  } finally {
    page.close()
  }
}
