import { Download, Settings, Zap } from 'lucide-react'
import { isRendering, startRender, useRenderStore } from '../store/useRenderStore'
import { useStudioStore } from '../store/useStudioStore'

/** The three pegs that hold animation paper in place. */
function PegMark() {
  return (
    <svg viewBox="0 0 44 12" className="h-3 w-11 shrink-0 fill-violet" aria-hidden>
      <rect y="2" width="13" height="8" rx="2" />
      <circle cx="22" cy="6" r="6" />
      <rect x="31" y="2" width="13" height="8" rx="2" />
    </svg>
  )
}

const button =
  'inline-flex h-10 items-center gap-2 rounded-lg px-4 text-[15px] font-semibold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50 disabled:saturate-50'

export function Header() {
  const isEmpty = useStudioStore((s) => !s.code.trim())
  const rendering = useRenderStore(isRendering)
  const hasVideo = useRenderStore((s) => s.job?.status === 'done')

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 border-b border-line bg-panel px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        <PegMark />
        <h1 className="text-lg leading-tight font-bold">Prayogi1997 Html to Video Motion</h1>
      </div>
      <p className="rounded-full border border-violet/40 bg-violet/10 px-2.5 py-0.5 text-[13px] whitespace-nowrap text-violet">
        In development
      </p>

      <div className="flex items-center gap-2 md:ml-auto">
        <button
          type="button"
          disabled
          aria-label="Settings"
          title="Settings are not available yet"
          className="grid size-10 place-items-center rounded-lg text-muted disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Settings className="size-[18px]" aria-hidden />
        </button>
        <button
          type="button"
          disabled={!hasVideo}
          title={hasVideo ? undefined : 'Render a video first'}
          onClick={() => window.location.assign('/api/render/file')}
          className={`${button} bg-emerald-400 text-emerald-950 enabled:hover:bg-emerald-300`}
        >
          <Download className="size-4" aria-hidden />
          Download
        </button>
        <button
          type="button"
          disabled={isEmpty || rendering}
          title={isEmpty ? 'Add your code first' : undefined}
          onClick={() => void startRender()}
          className={`${button} bg-linear-to-r from-[#2f62f0] to-[#8b3df5] text-white enabled:hover:brightness-110`}
        >
          <Zap className="size-4 fill-current" aria-hidden />
          {rendering ? 'Rendering…' : 'Render video'}
        </button>
      </div>
    </header>
  )
}
