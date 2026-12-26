import { Download, Play, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { RenderJob } from '../lib/renderJob'
import { getDimensions } from '../lib/video'
import { IS_TOUCH, IS_WEBSITE } from '../lib/website'
import {
  downloadUrl,
  isFinished,
  loadRender,
  removeRender,
  useRenderStore,
} from '../store/useRenderStore'

function formatTimeLeft(seconds: number) {
  if (seconds < 60) return `about ${Math.max(1, Math.round(seconds))} sec left`
  return `about ${Math.round(seconds / 60)} min left`
}

function formatSize(bytes: number) {
  return bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`
}

function describeSettings({ settings }: RenderJob) {
  const { width, height } = getDimensions(settings.resolution, settings.aspectRatio)
  return `${settings.format.toUpperCase()}, ${width} × ${height}, ${settings.fps} FPS, ${settings.duration} sec`
}

function JobDetails({ job }: { job: RenderJob }) {
  if (job.status === 'queued') {
    return <p className="flex-1 text-muted tabular-nums">Waiting, {describeSettings(job)}</p>
  }
  if (job.status === 'failed') {
    return (
      <p role="alert" className="flex-1 text-amber-300">
        The video could not be rendered. {job.error}
      </p>
    )
  }
  if (job.status === 'done') {
    return (
      <div role="status" className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1">
        <p className="font-semibold text-emerald-300">Your video is ready</p>
        <p className="text-muted tabular-nums">
          {describeSettings(job)}, {formatSize(job.fileSize ?? 0)}
        </p>
        {job.codeError && (
          <p className="text-amber-300">
            Check the video: your code reported an error ({job.codeError})
          </p>
        )}
      </div>
    )
  }
  const { framesDone, framesTotal, elapsed } = job
  const timeLeft = framesDone >= 10 ? (elapsed / framesDone) * (framesTotal - framesDone) : null
  return (
    <>
      <p className="tabular-nums">
        {job.status === 'finishing'
          ? 'Saving the video'
          : `Rendering frame ${framesDone} of ${framesTotal}`}
        {job.status === 'rendering' && timeLeft !== null && (
          <span className="text-muted">, {formatTimeLeft(timeLeft)}</span>
        )}
      </p>
      <progress
        aria-label="Render progress"
        value={framesDone}
        max={framesTotal}
        className="h-1.5 min-w-32 flex-1 appearance-none overflow-hidden rounded-full bg-raised [&::-moz-progress-bar]:bg-violet [&::-webkit-progress-bar]:bg-raised [&::-webkit-progress-value]:bg-violet"
      />
    </>
  )
}

const rowButton =
  'inline-flex h-8 items-center gap-2 rounded-lg border border-line px-3 transition-colors hover:bg-raised pointer-coarse:h-11'

/** The render queue: one line per video, under the header. */
export function RenderStatus() {
  const { jobs, requestError } = useRenderStore()
  const listRef = useRef<HTMLUListElement>(null)
  const activeIndex = jobs.findIndex((job) => !isFinished(job))
  useEffect(() => void loadRender(), [])
  const isWorking = IS_WEBSITE && activeIndex !== -1

  // Keep the video that is rendering in view when the list is longer than its box.
  useEffect(() => {
    const list = listRef.current
    const row = list?.children[activeIndex] as HTMLElement | undefined
    if (list && row) list.scrollTop = row.offsetTop - list.offsetTop
  }, [activeIndex])

  return (
    <>
      {requestError && (
        <p
          role="alert"
          className="shrink-0 border-b border-line px-4 py-2.5 text-sm text-amber-300 sm:px-5"
        >
          {requestError}
        </p>
      )}
      {isWorking && (
        <p className="shrink-0 px-4 pt-2.5 text-sm text-muted sm:px-5">
          {IS_TOUCH
            ? 'Keep this page open and the screen on. The video may pause while you use another app.'
            : 'Keep this page open. You can use other tabs in the meantime.'}
        </p>
      )}
      {jobs.length > 0 && (
        <ul
          ref={listRef}
          aria-label="Render queue"
          className="max-h-[156px] shrink-0 divide-y divide-line overflow-y-auto border-b border-line text-sm"
        >
          {jobs.map((job) => {
            const name = job.name ?? 'Untitled video'
            return (
              <li
                key={job.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-5"
              >
                <p className="max-w-52 truncate font-semibold" title={name}>
                  {name}
                </p>
                <JobDetails job={job} />
                {job.url && (
                  <a
                    href={job.url}
                    target="_blank"
                    aria-label={`Play ${name}`}
                    className={rowButton}
                  >
                    <Play className="size-4 fill-current" aria-hidden />
                    Play
                  </a>
                )}
                {job.status === 'done' && (
                  <a
                    href={downloadUrl(job)}
                    download={job.fileName}
                    aria-label={`Download ${name}`}
                    className={rowButton}
                  >
                    <Download className="size-4 text-emerald-300" aria-hidden />
                    Download
                  </a>
                )}
                {isFinished(job) ? (
                  <button
                    type="button"
                    aria-label={`Remove ${name} from the list`}
                    title="Remove from the list"
                    onClick={() => void removeRender(job)}
                    className="grid size-8 pointer-coarse:size-11 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label={`Cancel ${name}`}
                    onClick={() => void removeRender(job)}
                    className={rowButton}
                  >
                    Cancel
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
