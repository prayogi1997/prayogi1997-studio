import { Download, Zap } from 'lucide-react'
import { downloadUrl, isRendering, startRender, useRenderStore } from '../store/useRenderStore'
import { useStudioStore } from '../store/useStudioStore'

const button =
  'inline-flex h-10 items-center gap-2 rounded-lg px-4 text-[15px] font-semibold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50 disabled:saturate-50'

export function Header() {
  const isEmpty = useStudioStore((s) => !s.code.trim())
  const rendering = useRenderStore(isRendering)
  const latest = useRenderStore((s) => s.jobs.findLast((job) => job.status === 'done'))

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 border-b border-line bg-panel px-4 py-3 sm:px-5">
      <div className="flex items-center gap-3">
        <img src="/favicon.svg" alt="" className="h-10 w-auto shrink-0" />
        <h1 className="text-lg leading-tight font-bold">Prayogi1997 Html to Video Motion</h1>
      </div>
      <div className="flex items-center gap-2 sm:ml-auto">
        <button
          type="button"
          disabled={!latest}
          title={latest ? `Download ${latest.fileName}` : 'Render a video first'}
          onClick={() => latest && window.location.assign(downloadUrl(latest))}
          className={`${button} bg-emerald-400 text-emerald-950 enabled:hover:bg-emerald-300`}
        >
          <Download className="size-4" aria-hidden />
          Download
        </button>
        <button
          type="button"
          disabled={isEmpty}
          title={isEmpty ? 'Add your code first' : undefined}
          onClick={() => void startRender()}
          className={`${button} bg-linear-to-r from-[#2f62f0] to-[#8b3df5] text-white enabled:hover:brightness-110`}
        >
          <Zap className="size-4 fill-current" aria-hidden />
          {rendering ? 'Add to queue' : 'Render video'}
        </button>
      </div>
    </header>
  )
}
