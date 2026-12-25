import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Plugin } from 'vite'
import type { RenderJob, RenderRequest } from '../src/lib/renderJob.ts'
import { getDimensions, MAX_DURATION, MIN_DURATION } from '../src/lib/video.ts'
import { renderThumbnail, renderVideo } from './renderVideo.ts'

const MAX_BODY_BYTES = 100 * 1024 * 1024

interface ServerJob extends Omit<RenderJob, 'elapsed'> {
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

async function readRequest(req: IncomingMessage): Promise<RenderRequest> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new RequestError(413, 'The code is too large to render.')
    chunks.push(chunk)
  }
  try {
    const { html, settings: s } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const isValid =
      typeof html === 'string' &&
      Number.isInteger(s.duration) &&
      s.duration >= MIN_DURATION &&
      s.duration <= MAX_DURATION &&
      ['16:9', '9:16'].includes(s.aspectRatio) &&
      ['1080p', '4k'].includes(s.resolution) &&
      [30, 60].includes(s.fps) &&
      ['solid', 'transparent'].includes(s.background) &&
      ['mp4', 'mov'].includes(s.format) &&
      !(s.background === 'transparent' && s.format === 'mp4')
    if (isValid) return { html, settings: s }
  } catch {
    // Falls through to the error below.
  }
  throw new RequestError(400, 'The render settings are not valid.')
}

export function createRenderHandler() {
  // One render at a time. The finished video is kept until the next one starts.
  let job: ServerJob | undefined

  const isActive = () => job?.status === 'rendering' || job?.status === 'finishing'

  async function discardJob() {
    if (!job) return
    const { controller, finished, folder } = job
    controller.abort(new Error('cancelled'))
    await finished
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }

  async function startJob({ html, settings }: RenderRequest) {
    if (isActive()) throw new RequestError(409, 'Another video is still rendering.')
    const previous = job
    const id = randomUUID()
    const { width, height } = getDimensions(settings.resolution, settings.aspectRatio)
    const next: ServerJob = {
      id,
      status: 'rendering',
      framesDone: 0,
      framesTotal: settings.duration * settings.fps,
      startedAt: Date.now(),
      settings,
      fileName: `video-${width}x${height}-${settings.fps}fps-${id.slice(0, 4)}.${settings.format}`,
      folder: '',
      filePath: '',
      controller: new AbortController(),
      finished: Promise.resolve(),
    }
    job = next
    next.finished = (async () => {
      try {
        if (previous) await rm(previous.folder, { recursive: true, force: true }).catch(() => {})
        next.folder = await mkdtemp(path.join(tmpdir(), 'html-to-video-'))
        next.filePath = path.join(next.folder, `video.${settings.format}`)
        await renderVideo({
          html,
          settings,
          outputPath: next.filePath,
          signal: next.controller.signal,
          onFrame: (framesDone) => {
            next.framesDone = framesDone
            if (framesDone === next.framesTotal) next.status = 'finishing'
          },
          onCodeError: (message) => (next.codeError = message),
        })
        next.fileSize = (await stat(next.filePath)).size
        next.status = 'done'
      } catch (error) {
        next.status = next.controller.signal.aborted ? 'cancelled' : 'failed'
        if (next.status === 'failed') {
          next.error = error instanceof Error ? error.message : String(error)
        }
      }
    })()
  }

  function describeJob(): RenderJob | null {
    if (!job) return null
    const { startedAt, folder, filePath, controller, finished, ...visible } = job
    return { ...visible, elapsed: (Date.now() - startedAt) / 1000 }
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const route = `${req.method} ${req.url?.split('?')[0]}`

    if (route === 'GET /file') {
      if (job?.status !== 'done') throw new RequestError(404, 'There is no finished video.')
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
    if (route === 'POST /thumbnail') {
      const request = await readRequest(req)
      if (isActive()) throw new RequestError(409, 'A video is still rendering.')
      const { duration, fps, aspectRatio } = request.settings
      const width = aspectRatio === '16:9' ? 480 : 270
      const image = await renderThumbnail(request, Math.floor((duration * fps) / 2), width)
      res.setHeader('Content-Type', 'image/png')
      res.end(image)
      return
    }
    if (route === 'POST /') {
      await startJob(await readRequest(req))
    } else if (route === 'DELETE /') {
      if (isActive()) {
        job?.controller.abort(new Error('cancelled'))
        await job?.finished
      }
    } else if (route !== 'GET /') {
      throw new RequestError(404, 'Not found.')
    }
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(describeJob()))
  }

  const middleware = (req: IncomingMessage, res: ServerResponse) => {
    handle(req, res).catch((error) => {
      res.statusCode = error instanceof RequestError ? error.status : 500
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ message: error.message }))
    })
  }
  return { middleware, discardJob }
}

/** Adds /api/render to `npm run dev` and `npm run preview`. */
export function renderApi(): Plugin {
  return {
    name: 'render-api',
    configureServer(server) {
      const { middleware, discardJob } = createRenderHandler()
      server.middlewares.use('/api/render', middleware)
      server.httpServer?.on('close', () => void discardJob())
    },
    configurePreviewServer(server) {
      const { middleware, discardJob } = createRenderHandler()
      server.middlewares.use('/api/render', middleware)
      server.httpServer.on('close', () => void discardJob())
    },
  }
}
