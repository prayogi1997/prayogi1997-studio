import { Header } from './Header'
import { PreviewPanel } from './PreviewPanel'
import { RenderStatus } from './RenderStatus'
import { SettingsPanel } from './SettingsPanel'
import { SourcePanel } from './SourcePanel'
import { Timeline } from './Timeline'

export default function MotionApp() {
  return (
    <div className="flex min-h-full flex-col lg:h-full lg:min-h-[720px]">
      <Header />
      <RenderStatus />
      <main className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_clamp(390px,31vw,560px)]">
          <PreviewPanel />
          <div className="flex min-h-0 min-w-0 flex-col border-t border-line bg-panel lg:overflow-y-auto lg:border-t-0 lg:border-l">
            <SourcePanel />
            <SettingsPanel />
          </div>
        </div>
        <Timeline />
      </main>
    </div>
  )
}
