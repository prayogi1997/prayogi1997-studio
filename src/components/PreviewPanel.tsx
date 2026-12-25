import { ArrowRight, FileCodeCorner, Scan, SquarePlay } from 'lucide-react'
import { useState } from 'react'
import { getDimensions } from '../lib/video'
import { useStudioStore } from '../store/useStudioStore'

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

export function PreviewPanel() {
  const { aspectRatio, resolution, fps } = useStudioStore((s) => s.settings)
  const { width, height } = getDimensions(resolution, aspectRatio)
  const [safeZone, setSafeZone] = useState(false)

  return (
    <section
      aria-label="Live preview"
      className="flex min-h-[400px] min-w-0 flex-col gap-3 p-4 sm:px-5 lg:min-h-0"
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold">Live preview</h2>
          <p data-testid="output-spec" className="text-sm text-muted tabular-nums">
            {width} × {height}, {fps} FPS
          </p>
        </div>
        <button
          type="button"
          aria-pressed={safeZone}
          onClick={() => setSafeZone(!safeZone)}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors hover:bg-raised aria-pressed:border-cyan aria-pressed:text-cyan"
        >
          <Scan className="size-4" aria-hidden />
          Safe zone
        </button>
      </div>

      {/* The frame is the largest box of the output ratio that fits the stage. */}
      <div className="@container-size grid min-h-0 flex-1 place-items-center">
        <div
          data-testid="preview-frame"
          className="relative grid place-items-center overflow-hidden rounded-lg bg-panel text-center ring-1 ring-line ring-inset"
          style={{
            aspectRatio: `${width} / ${height}`,
            width: `min(100cqw, 100cqh * ${width / height})`,
          }}
        >
          <div className="flex flex-col items-center px-4">
            <div className="mb-4 flex items-center gap-2" aria-hidden>
              <FileCodeCorner className="size-12 text-cyan" strokeWidth={1.25} />
              <ArrowRight className="size-5 text-muted" />
              <SquarePlay className="size-12 text-violet" strokeWidth={1.25} />
            </div>
            <p className="text-lg font-semibold text-balance">Preview is not available yet</p>
            <p className="mt-1 text-sm text-balance text-muted">
              Your HTML, CSS and JavaScript will play here
            </p>
          </div>
          {safeZone && <SafeZone />}
        </div>
      </div>
    </section>
  )
}
