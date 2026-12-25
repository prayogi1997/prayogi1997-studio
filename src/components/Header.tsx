import { Download, Zap } from 'lucide-react'
import { downloadUrl, isRendering, startRender, useRenderStore } from '../store/useRenderStore'
import { useStudioStore } from '../store/useStudioStore'
import { AppHeader, headerButton } from './AppHeader'

export function Header() {
  const isEmpty = useStudioStore((s) => !s.code.trim())
  const rendering = useRenderStore(isRendering)
  const latest = useRenderStore((s) => s.jobs.findLast((job) => job.status === 'done'))

  return (
    <AppHeader title="Prayogi1997 Html to Video Motion">
        <button
          type="button"
          disabled={!latest}
          title={latest ? `Download ${latest.fileName}` : 'Render a video first'}
          onClick={() => latest && window.location.assign(downloadUrl(latest))}
          className={`${headerButton} bg-emerald-400 text-emerald-950 enabled:hover:bg-emerald-300`}
        >
          <Download className="size-4" aria-hidden />
          Download
        </button>
        <button
          type="button"
          disabled={isEmpty}
          title={isEmpty ? 'Add your code first' : undefined}
          onClick={() => void startRender()}
          className={`${headerButton} bg-linear-to-r from-[#2f62f0] to-[#8b3df5] text-white enabled:hover:brightness-110`}
        >
          <Zap className="size-4 fill-current" aria-hidden />
          {rendering ? 'Add to queue' : 'Render video'}
        </button>
    </AppHeader>
  )
}
