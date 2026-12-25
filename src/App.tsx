import { Header } from './components/Header'
import { PreviewPanel } from './components/PreviewPanel'
import { RenderStatus } from './components/RenderStatus'
import { SettingsPanel } from './components/SettingsPanel'
import { SourcePanel } from './components/SourcePanel'
import { Timeline } from './components/Timeline'

export function App() {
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
