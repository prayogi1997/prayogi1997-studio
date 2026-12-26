import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Plugin } from 'vite'
import type { RenderJob, RenderRequest } from '../src/lib/renderJob.ts'
import { getDimensions, isMaxSize, MAX_DURATION, MAX_GRAIN, MIN_DURATION } from '../src/lib/video.ts'
import { renderStills, renderVideo } from './renderVideo.ts'

const MAX_BODY_BYTES = 100 * 1024 * 1024
const MAX_STILLS = 10

interface ServerJob extends Omit<RenderJob, 'elapsed'> {
  html: string
  startedAt: number
  folder: string
  filePath: string
  controller: AbortController
  finished: Promise<void>
}

class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface StillsRequest extends RenderRequest {
  frames: number[]
  width: number
}

async function readRequest(req: IncomingMessage): Promise<RenderRequest & Partial<StillsRequest>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, 'The code is too large to render.')
    chunks.push(chunk)
  }
  try {
    const { html, name, settings: s, frames, width } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const isValid =
      typeof html === 'string' &&
      (name === undefined || (typeof name === 'string' && name.length <= 100)) &&
      Number.isInteger(s.duration) &&
      s.duration >= MIN_DURATION &&
      s.duration <= MAX_DURATION &&
      ['16:9', '9:16'].includes(s.aspectRatio) &&
      ['1080p', '4k'].includes(s.resolution) &&
      [30, 60].includes(s.fps) &&
      ['solid', 'transparent'].includes(s.background) &&
      ['mp4', 'mov'].includes(s.format) &&
      Number.isInteger(s.grain) &&
      s.grain >= 0 &&
      s.grain <= MAX_GRAIN &&
      (s.maxSize === undefined || isMaxSize(s.maxSize)) &&
      !(s.background === 'transparent' && s.format === 'mp4')
    if (isValid) return { html, name, settings: s, frames, width }
  } catch {
    // Falls through to the error below.
  }
  throw new RequestError(400, 'The render settings are not valid.')
}

/** Safe in a file name and in an HTTP header. */
const toFileName = (name = '') =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'video'

function readStillsRequest({ frames, width, ...request }: RenderRequest & Partial<StillsRequest>) {
  const { duration, fps, resolution, aspectRatio } = request.settings
  const isInside = (value: unknown, max: number) =>
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max
  const isValid =
    Array.isArray(frames) &&
    frames.length > 0 &&
    frames.length <= MAX_STILLS &&
    frames.every((frame) => isInside(frame, duration * fps - 1)) &&
    isInside(width, getDimensions(resolution, aspectRatio).width) &&
    width! >= 16
  if (!isValid) throw new RequestError(400, 'The render settings are not valid.')
  return { request, frames: frames!, width: width! }
}

export function createRenderHandler() {
  // Rendered one at a time, in order. Finished videos stay until they are removed.
  const jobs: ServerJob[] = []
  let isRunning = false
  /** A video waits for this, because both together need too much memory. */
  let estimate: Promise<unknown> = Promise.resolve()

  function addJob({ html, name, settings }: RenderRequest) {
    // A double click must not render the same video twice.
    const isWaiting = jobs.some(
      (job) =>
        !['done', 'failed'].includes(job.status) &&
        job.html === html &&
        JSON.stringify(job.settings) === JSON.stringify(settings),
    )
    if (isWaiting) return
    const id = randomUUID()
    const { width, height } = getDimensions(settings.resolution, settings.aspectRatio)
    jobs.push({
      id,
      name,
      html,
      status: 'queued',
      framesDone: 0,
      framesTotal: settings.duration * settings.fps,
      startedAt: 0,
      settings,
      fileName: `${toFileName(name)}-${width}x${height}-${settings.fps}fps-${id.slice(0, 4)}.${settings.format}`,
      folder: '',
      filePath: '',
      controller: new AbortController(),
      finished: Promise.resolve(),
    })
    void runQueue()
  }

  async function runQueue() {
    if (isRunning) return
    isRunning = true
    for (;;) {
      const next = jobs.find((job) => job.status === 'queued')
      if (!next) break
      next.finished = estimate.then(() => renderJob(next))
      await next.finished
    }
    isRunning = false
  }

  /** Never rejects: a failed video must not stop the ones after it. */
  async function renderJob(job: ServerJob) {
    job.status = 'rendering'
    job.startedAt = Date.now()
    try {
      job.folder = await mkdtemp(path.join(tmpdir(), 'html-to-video-'))
      job.filePath = path.join(job.folder, `video.${job.settings.format}`)
      await renderVideo({
        html: job.html,
        settings: job.settings,
        outputPath: job.filePath,
        signal: job.controller.signal,
        onFrame: (framesDone) => {
          job.framesDone = framesDone
          if (framesDone === job.framesTotal) job.status = 'finishing'
        },
        onCodeError: (message) => (job.codeError = message),
      })
      job.fileSize = (await stat(job.filePath)).size
      job.status = 'done'
    } catch (error) {
      job.status = 'failed'
      job.error = error instanceof Error ? error.message : String(error)
      if (job.folder) await removeFolder(job.folder)
    }
    job.html = '' // can be many megabytes
  }

  const removeFolder = (folder: string) =>
    rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})

  /** Renders one second from the middle, and returns the size in bytes that all of it would have. */
  async function estimateSize({ html, settings }: RenderRequest, signal: AbortSignal) {
    const total = settings.duration * settings.fps
    const count = Math.min(total, settings.fps)
    const folder = await mkdtemp(path.join(tmpdir(), 'html-to-video-'))
    try {
      const outputPath = path.join(folder, `part.${settings.format}`)
      await renderVideo({
        html,
        settings: { ...settings, maxSize: 0 },
        outputPath,
        signal,
        part: { start: Math.floor((total - count) / 2), count },
        onFrame() {},
        onCodeError() {},
      })
      return ((await stat(outputPath)).size * total) / count
    } finally {
      await removeFolder(folder)
    }
  }

  /** Takes a video out of the queue: stops it if needed and deletes its file. */
  async function removeJob(job: ServerJob) {
    jobs.splice(jobs.indexOf(job), 1)
    job.controller.abort(new Error('cancelled'))
    await job.finished
    if (job.folder) await removeFolder(job.folder)
  }

  const discardJobs = async () => void (await Promise.all([...jobs].map(removeJob)))

  function describeJobs(): RenderJob[] {
    return jobs.map(({ html, startedAt, folder, filePath, controller, finished, ...visible }) => ({
      ...visible,
      elapsed: startedAt ? (Date.now() - startedAt) / 1000 : 0,
    }))
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const [, action = '', id = ''] = (req.url ?? '/').split('?')[0].split('/')
    const route = `${req.method} /${action}`

    if (route === 'GET /file') {
      const job = jobs.find((job) => job.id === id)
      if (job?.status !== 'done') throw new RequestError(404, 'This video is no longer available.')
      res.setHeader('Content-Type', job.settings.format === 'mov' ? 'video/quicktime' : 'video/mp4')
      res.setHeader('Content-Length', String(job.fileSize))
      res.setHeader('Content-Disposition', `attachment; filename="${job.fileName}"`)
      createReadStream(job.filePath)
        .on('error', () => res.destroy())
        .pipe(res)
      return
    }
    // Other websites open in the same browser must not start or stop renders.
    if (req.method !== 'GET' && req.headers.origin !== `http://${req.headers.host}`) {
      throw new RequestError(403, 'Renders can only be started from the app itself.')
    }
    if (route === 'POST /stills') {
      const { request, frames, width } = readStillsRequest(await readRequest(req))
      if (isRunning) throw new RequestError(409, 'A video is still rendering.')
      const stills = await renderStills(request, frames, width)
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(stills.map((still) => still.toString('base64'))))
      return
    }
    if (route === 'POST /estimate') {
      const request = await readRequest(req)
      if (isRunning) throw new RequestError(409, 'A video is still rendering.')
      const controller = new AbortController()
      res.on('close', () => controller.abort(new Error('cancelled')))
      await estimate
      const work = estimateSize(request, controller.signal)
      estimate = work.catch(() => {})
      const size = await work
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ size }))
      return
    }
    if (route === 'POST /') {
      addJob(await readRequest(req))
    } else if (req.method === 'DELETE') {
      const job = jobs.find((job) => job.id === action)
      if (job) await removeJob(job)
    } else if (route !== 'GET /') {
      throw new RequestError(404, 'Not found.')
    }
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(describeJobs()))
  }

  const middleware = (req: IncomingMessage, res: ServerResponse) => {
    handle(req, res).catch((error) => {
      res.statusCode = error instanceof RequestError ? error.status : 500
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ message: error.message }))
    })
  }
  return { middleware, discardJobs }
}

/** Adds /api/render to `npm run dev` and `npm run preview`. */
export function renderApi(): Plugin {
  return {
    name: 'render-api',
    configureServer(server) {
      const { middleware, discardJobs } = createRenderHandler()
      server.middlewares.use('/api/render', middleware)
      server.httpServer?.on('close', () => void discardJobs())
    },
    configurePreviewServer(server) {
      const { middleware, discardJobs } = createRenderHandler()
      server.middlewares.use('/api/render', middleware)
      server.httpServer.on('close', () => void discardJobs())
    },
  }
}
