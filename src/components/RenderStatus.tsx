import { useEffect } from 'react'
import { getDimensions } from '../lib/video'
import { cancelRender, loadRender, useRenderStore } from '../store/useRenderStore'

function formatTimeLeft(seconds: number) {
  if (seconds < 60) return `about ${Math.max(1, Math.round(seconds))} sec left`
  return `about ${Math.round(seconds / 60)} min left`
}

function formatSize(bytes: number) {
  return bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`
}

/** One line under the header about the latest render. */
export function RenderStatus() {
  const { job, requestError } = useRenderStore()
  useEffect(() => void loadRender(), [])

  const row =
    'flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 text-sm sm:px-5'

  if (requestError) {
    return (
      <p role="alert" className={`${row} text-amber-300`}>
        {requestError}
      </p>
    )
  }
  if (!job || job.status === 'cancelled') return null

  if (job.status === 'failed') {
    return (
      <p role="alert" className={`${row} text-amber-300`}>
        The video could not be rendered. {job.error}
      </p>
    )
  }

  if (job.status === 'done') {
    const { settings, fileSize = 0, codeError } = job
    const { width, height } = getDimensions(settings.resolution, settings.aspectRatio)
    return (
      <div role="status" className={row}>
        <p className="font-semibold text-emerald-300">Your video is ready</p>
        <p className="text-muted tabular-nums">
          {settings.format === 'mp4' ? 'MP4' : 'WebM'}, {width} × {height}, {settings.fps} FPS,{' '}
          {settings.duration} sec, {formatSize(fileSize)}
        </p>
        {codeError && (
          <p className="text-amber-300">
            Check the video: your code reported an error ({codeError})
          </p>
        )}
      </div>
    )
  }

  const { framesDone, framesTotal, elapsed } = job
  const timeLeft = framesDone >= 10 ? (elapsed / framesDone) * (framesTotal - framesDone) : null
  return (
    <div className={row}>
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
      <button
        type="button"
        onClick={() => void cancelRender()}
        className="rounded-lg border border-line px-3 py-1 transition-colors hover:bg-raised"
      >
        Cancel
      </button>
    </div>
  )
}
