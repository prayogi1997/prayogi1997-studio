// The render queue of the website. It does what server/renderApi.ts does on a computer.
import type { RenderJob } from '../lib/renderJob'
import { getDimensions, type VideoSettings } from '../lib/video'
import { usePlaybackStore } from '../store/usePlaybackStore'
import { renderOnDevice } from './renderOnDevice'
import { removeOldFiles } from './videoFile'

interface QueueItem {
  code: string
  settings: VideoSettings
  name?: string
}

interface Entry extends QueueItem {
  job: RenderJob
  controller: AbortController
  startedAt: number
  remove?: () => void
}

const entries: Entry[] = []
let isRunning = false
let publish: (jobs: RenderJob[]) => void = () => {}

const show = () =>
  publish(
    entries.map(({ job, startedAt }) => ({
      ...job,
      elapsed: startedAt ? (performance.now() - startedAt) / 1000 : 0,
    })),
  )

const toFileName = (name = '') =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'video'

const isBusy = () => entries.some(({ job }) => !['done', 'failed'].includes(job.status))
const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

export function onQueueChange(listener: typeof publish) {
  publish = listener
  void removeOldFiles()
}

export function addToQueue(item: QueueItem) {
  // A double tap must not render the same video twice.
  const isWaiting = entries.some(
    ({ job, code, settings }) =>
      !['done', 'failed'].includes(job.status) &&
      code === item.code &&
      JSON.stringify(settings) === JSON.stringify(item.settings),
  )
  if (isWaiting) return
  const { settings, name } = item
  const id = crypto.randomUUID()
  const { width, height } = getDimensions(settings.resolution, settings.aspectRatio)
  entries.push({
    ...item,
    controller: new AbortController(),
    startedAt: 0,
    job: {
      id,
      name,
      status: 'queued',
      framesDone: 0,
      framesTotal: settings.duration * settings.fps,
      elapsed: 0,
      settings,
      fileName: `${toFileName(name)}-${width}x${height}-${settings.fps}fps-${id.slice(0, 4)}.${settings.format}`,
    },
  })
  show()
  void runQueue()
}

async function runQueue() {
  if (isRunning) return
  isRunning = true
  addEventListener('beforeunload', warnBeforeLeaving)
  // The system would pause the page when the screen turns off. The lock ends with every pause.
  let lock: WakeLockSentinel | undefined
  const keepAwake = async () => {
    if (!document.hidden) {
      lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
    }
  }
  document.addEventListener('visibilitychange', keepAwake)
  await keepAwake()
  // Browsers may freeze tabs in the background to save energy, but not while they hold a lock.
  let releaseTab = () => {}
  void navigator.locks
    ?.request(`render ${crypto.randomUUID()}`, () => new Promise<void>((resolve) => (releaseTab = resolve)))
    .catch(() => {})
  while (isBusy()) await renderEntry(entries.find(({ job }) => job.status === 'queued')!)
  document.removeEventListener('visibilitychange', keepAwake)
  void lock?.release()
  releaseTab()
  removeEventListener('beforeunload', warnBeforeLeaving)
  isRunning = false
}

/** Never rejects: a failed video must not stop the ones after it. */
async function renderEntry(entry: Entry) {
  const { job, code, settings, controller } = entry
  // The preview would take half of the speed.
  usePlaybackStore.getState().setPlaying(false)
  job.status = 'rendering'
  entry.startedAt = performance.now()
  show()
  let shownAt = 0
  try {
    const { file, remove } = await renderOnDevice({
      code,
      settings,
      signal: controller.signal,
      onFrame: (framesDone) => {
        job.framesDone = framesDone
        if (framesDone === job.framesTotal) job.status = 'finishing'
        else if (performance.now() - shownAt < 250) return
        shownAt = performance.now()
        show()
      },
      onCodeError: (message) => (job.codeError ??= message),
    })
    entry.remove = remove
    job.fileSize = file.size
    job.url = URL.createObjectURL(file)
    job.status = 'done'
    if (controller.signal.aborted) clean(entry) // cancelled at the very end
  } catch (error) {
    job.status = 'failed'
    job.error = error instanceof Error ? error.message : String(error)
  }
  entry.code = ''
  show()
}

function clean({ job, remove }: Entry) {
  if (job.url) URL.revokeObjectURL(job.url)
  remove?.()
}

/** Cancels a waiting or running render, or deletes a finished video. */
export function removeFromQueue(id: string) {
  const index = entries.findIndex(({ job }) => job.id === id)
  if (index === -1) return
  const [entry] = entries.splice(index, 1)
  entry.controller.abort(new Error('Cancelled.'))
  clean(entry)
  show()
}
