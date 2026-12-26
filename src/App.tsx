import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react'
import { HomePage } from './components/HomePage'
import { t, useLanguage } from './lib/i18n'

// Each app loads only when it is opened.
const MotionApp = lazy(() => import('./components/MotionApp'))
const VectorApp = lazy(() => import('./vector/VectorApp'))
const UploadApp = lazy(() => import('./upload/UploadApp'))

const PAGES = {
  '#/motion': { title: 'Prayogi1997 Html to Video Motion', Page: MotionApp },
  '#/vector': { title: 'Prayogi1997 Image to Vector', Page: VectorApp },
  '#/upload': { title: 'Prayogi1997 Upload', Page: UploadApp },
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function App() {
  const language = useLanguage()
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const page = hash in PAGES ? PAGES[hash as keyof typeof PAGES] : null

  useEffect(() => {
    document.title = page?.title ?? 'Prayogi1997'
  }, [page])

  if (!page) return <HomePage key={language} />
  return (
    <Suspense fallback={<p className="p-5 text-sm text-muted">{t('Loading…')}</p>}>
      {/* The key draws every text again in the new language. */}
      <page.Page key={language} />
    </Suspense>
  )
}
