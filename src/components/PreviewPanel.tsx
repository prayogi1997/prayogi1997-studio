import { ArrowRight, Camera, FileCodeCorner, RotateCcw, Scan, SquarePlay } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CodeError } from '../lib/errorReport'
import { buildPreviewDocument, findCodeLine } from '../lib/previewDocument'
import { saveFile } from '../lib/saveFile'
import { takeStills, toPicture } from '../lib/stills'
import { getDimensions } from '../lib/video'
import { usePlaybackStore } from '../store/usePlaybackStore'
import { getVideoName, useStudioStore } from '../store/useStudioStore'
import { CodeErrorMessage } from './CodeErrorMessage'
import { PreviewStage } from './PreviewStage'
import { t, trError } from '../lib/i18n'

const TYPING_PAUSE_MS = 400
const RESTART_DELAY_MS = 100

/** The element that goes full screen. */
export const STAGE_ID = 'preview-stage'

const toolButton =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-50 aria-pressed:border-cyan aria-pressed:text-cyan'

/** Corner marks at 5% from each edge: keep text and logos inside them. */
function SafeZone() {
  const corner = 'absolute size-[8%] border-cyan'
  return (
    <div data-testid="safe-zone" className="pointer-events-none absolute inset-[5%]" aria-hidden>
      <span className={`${corner} top-0 left-0 border-t-2 border-l-2`} />
      <span className={`${corner} top-0 right-0 border-t-2 border-r-2`} />
      <span className={`${corner} bottom-0 left-0 border-b-2 border-l-2`} />
      <span className={`${corner} right-0 bottom-0 border-r-2 border-b-2`} />
    </div>
  )
}

/** Saves the frame at the playhead in the size of the video. */
function SaveFrame() {
  const isEmpty = useStudioStore((s) => !s.code.trim())
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(type: 'png' | 'jpg') {
    const { code, settings } = useStudioStore.getState()
    const { fps, duration } = settings
    const frame = Math.min(duration * fps - 1, Math.round(usePlaybackStore.getState().time * fps))
    setIsSaving(true)
    setError('')
    try {
      const [still] = await takeStills(code, settings, [frame])
      let file = still
      if (type === 'jpg') {
        const bitmap = await createImageBitmap(still)
        file = await toPicture(bitmap, bitmap.width, bitmap.height, 'jpg')
        bitmap.close()
      }
      const name = (getVideoName() ?? 'video').replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim()
      saveFile(file, `${name}-${frame}.${type}`, file.type)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setIsSaving(false)
  }

  return (
    <div role="group" aria-label={t('Save this frame')} className="flex items-center gap-2">
      <Camera className="size-4 text-muted" aria-hidden />
      {(['png', 'jpg'] as const).map((type) => (
        <button
          key={type}
          type="button"
          disabled={isEmpty || isSaving}
          aria-label={t('Save this frame as {format}', { format: type.toUpperCase() })}
          title={t('Save this frame as {format}', { format: type.toUpperCase() })}
          onClick={() => void save(type)}
          className={toolButton}
        >
          {type.toUpperCase()}
        </button>
      ))}
      {error && (
        <p role="alert" className="text-sm text-amber-300">
          {trError(error)}
        </p>
      )}
    </div>
  )
}

export function PreviewPanel() {
  const { aspectRatio, resolution, fps, duration, background, backdrop } = useStudioStore((s) => s.settings)
  const code = useStudioStore((s) => s.code)
  const { width, height } = getDimensions(resolution, aspectRatio)
  // The page is always laid out at 1080p, so 4K gets sharper instead of smaller.
  const page = getDimensions('1080p', aspectRatio)
  const [safeZone, setSafeZone] = useState(false)

  // Each run loads the page again.
  const [preview, setPreview] = useState(() => ({ code, html: buildPreviewDocument(code), run: 0 }))
  const [error, setError] = useState<(CodeError & { run: number }) | null>(null)
  const { html, run } = preview
  const isEmpty = !code.trim()
  const currentError = !isEmpty && error?.run === run ? error : undefined

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = buildPreviewDocument(code)
      setPreview((prev) => (prev.html === next ? prev : { code, html: next, run: prev.run + 1 }))
    }, TYPING_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [code])

  // Start playing when there is something to play, and rewind when there is not.
  useEffect(() => {
    const { seek, setPlaying } = usePlaybackStore.getState()
    seek(0)
    setPlaying(!isEmpty)
  }, [isEmpty])

  // Short delay, so dragging backwards does not reload the page on every move.
  const restartTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const handleRestart = useCallback(() => {
    clearTimeout(restartTimer.current)
    restartTimer.current = setTimeout(
      () => setPreview((prev) => ({ ...prev, run: prev.run + 1 })),
      RESTART_DELAY_MS,
    )
  }, [])

  const handleError = useCallback(
    (message: string, lines: number[]) => {
      let line: number | undefined
      for (const candidate of lines) line ??= findCodeLine(preview.code, preview.html, candidate)
      setError({ run: preview.run, message, line })
    },
    [preview],
  )

  return (
    <section
      aria-label={t('Live preview')}
      className="flex min-h-[400px] min-w-0 flex-col gap-3 p-4 sm:px-5 lg:min-h-0"
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold">{t('Live preview')}</h2>
          <p data-testid="output-spec" className="text-sm text-muted tabular-nums">
            {width} × {height}, {fps} FPS
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SaveFrame />
          <button
            type="button"
            disabled={isEmpty}
            onClick={() => {
              usePlaybackStore.getState().seek(0)
              usePlaybackStore.getState().setPlaying(true)
            }}
            className={toolButton}
          >
            <RotateCcw className="size-4" aria-hidden />
            {t('Replay')}
          </button>
          <button
            type="button"
            aria-pressed={safeZone}
            onClick={() => setSafeZone(!safeZone)}
            className={toolButton}
          >
            <Scan className="size-4" aria-hidden />
            {t('Safe zone')}
          </button>
        </div>
      </div>

      {/* The frame is the largest box of the output ratio that fits the stage. */}
      <div id={STAGE_ID} className="@container-size grid min-h-0 flex-1 place-items-center">
        <div
          data-testid="preview-frame"
          className="relative grid place-items-center overflow-hidden rounded-lg bg-panel text-center ring-1 ring-line ring-inset"
          style={{
            aspectRatio: `${width} / ${height}`,
            width: `min(100cqw, 100cqh * ${width / height})`,
          }}
        >
          {isEmpty ? (
            <div className="flex flex-col items-center px-4">
              <div className="mb-4 flex items-center gap-2" aria-hidden>
                <FileCodeCorner className="size-12 text-cyan" strokeWidth={1.25} />
                <ArrowRight className="size-5 text-muted" />
                <SquarePlay className="size-12 text-violet" strokeWidth={1.25} />
              </div>
              <p className="text-lg font-semibold text-balance">{t('Nothing to preview yet')}</p>
              <p className="mt-1 text-sm text-balance text-muted">
                {t('Type or paste your code in the editor to see it here')}
              </p>
            </div>
          ) : (
            <PreviewStage
              // Pages often measure themselves once, so a new shape needs a fresh load.
              key={`${run} ${aspectRatio}`}
              html={html}
              width={page.width}
              height={page.height}
              fps={fps}
              duration={duration}
              transparent={background === 'transparent'}
              backdrop={backdrop}
              onError={handleError}
              onRestart={handleRestart}
            />
          )}
          {safeZone && <SafeZone />}
        </div>
      </div>

      {currentError && <CodeErrorMessage key={currentError.message} error={currentError} />}
    </section>
  )
}
