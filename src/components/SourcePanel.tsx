import { ClipboardPaste, LayoutGrid, Trash2, Undo2, X } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { setSourceTab, useSourceTab } from '../store/useSourceTab'
import { useSaveFailed, useStudioStore } from '../store/useStudioStore'
import { IS_TOUCH } from '../lib/website'
import type { CodeEditorHandle } from './CodeEditor'
import { TemplatesDialog } from './TemplatesDialog'
import { TouchEditor } from './TouchEditor'
import { t } from '../lib/i18n'

// The editor is large, so the rest of the app shows up first.
const CodeEditor = lazy(() => import('./CodeEditor'))

// It brings its own reader for JavaScript.
const QuickEdit = lazy(() => import('./QuickEdit').then((file) => ({ default: file.QuickEdit })))
const LayersPanel = lazy(() => import('./LayersPanel').then((file) => ({ default: file.LayersPanel })))
const TAB_NAMES = { quick: 'Quick edit', layers: 'Layers', code: 'Code' } as const

const PLACEHOLDER = 'Paste an HTML page or a draw() script here'

const actionButton =
  'inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium pointer-coarse:h-11 transition-colors enabled:hover:bg-raised disabled:opacity-50'

export function SourcePanel() {
  const code = useStudioStore((s) => s.code)
  const setCode = useStudioStore((s) => s.setCode)
  const setName = useStudioStore((s) => s.setName)
  const openProject = useStudioStore((s) => s.openProject)
  const replaced = useStudioStore((s) => s.replaced)
  const undoOpen = useStudioStore((s) => s.undoOpen)
  const dismissReplaced = useStudioStore((s) => s.dismissReplaced)
  const saveFailed = useSaveFailed()

  const { tab } = useSourceTab()
  const editorRef = useRef<CodeEditorHandle>(null)
  const [cleared, setCleared] = useState({ code: '', name: '' })
  const [showTemplates, setShowTemplates] = useState(false)
  const [pasteError, setPasteError] = useState(false)

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText()
      // Without a visible cursor, new code would end up in the middle of the old one.
      flushSync(() => setSourceTab('code'))
      if (IS_TOUCH) openProject(text, {})
      else editorRef.current?.insert(text)
      setPasteError(false)
    } catch {
      setPasteError(true)
    }
  }

  function handleClear() {
    setCleared({ code, name: useStudioStore.getState().name })
    setCode('')
    setName('')
    setSourceTab('code')
  }

  return (
    <section
      aria-label={t('Code')}
      className={`@container ${tab === 'layers' ? 'lg:min-h-[480px]' : 'lg:min-h-80'} flex h-[420px] min-w-0 flex-col lg:h-auto lg:flex-1`}
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pr-2 pl-4">
        <div role="tablist" aria-label={t('Code')} className="flex h-full gap-4 @max-[380px]:gap-2.5">
          {(['quick', 'layers', 'code'] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={`tab-${name}`}
              aria-controls="source-content"
              aria-selected={tab === name}
              onClick={() => setSourceTab(name)}
              className="border-y-2 border-transparent text-[15px] font-semibold whitespace-nowrap text-muted transition-colors hover:text-ink aria-selected:border-b-cyan aria-selected:text-ink"
            >
              {t(TAB_NAMES[name])}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <button type="button" className={actionButton} onClick={() => setShowTemplates(true)}>
            <LayoutGrid className="size-4" aria-hidden />
            <span className="@max-[430px]:sr-only">{t('Templates')}</span>
          </button>
          <button type="button" className={actionButton} onClick={handlePaste}>
            <ClipboardPaste className="size-4" aria-hidden />
            <span className="@max-[520px]:sr-only">{t('Paste')}</span>
          </button>
          {code === '' && cleared.code !== '' ? (
            <button
              type="button"
              className={actionButton}
              onClick={() => {
                setCode(cleared.code)
                setName(cleared.name)
              }}
            >
              <Undo2 className="size-4" aria-hidden />
              <span className="@max-[520px]:sr-only">{t('Undo clear')}</span>
            </button>
          ) : (
            <button
              type="button"
              className={actionButton}
              disabled={code === ''}
              onClick={handleClear}
            >
              <Trash2 className="size-4" aria-hidden />
              <span className="@max-[520px]:sr-only">{t('Clear')}</span>
            </button>
          )}
        </div>
      </div>

      {showTemplates && <TemplatesDialog onClose={() => setShowTemplates(false)} />}
      {replaced && (
        <div role="status" className="flex items-center gap-1 bg-raised py-1 pr-2 pl-4 text-sm">
          <span className="mr-auto">{t('Your previous code was replaced.')}</span>
          <button type="button" className={`${actionButton} text-cyan`} onClick={undoOpen}>
            <Undo2 className="size-4" aria-hidden />
            {t('Undo')}
          </button>
          <button
            type="button"
            aria-label={t('Dismiss')}
            className={actionButton}
            onClick={dismissReplaced}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}
      {saveFailed && (
        <p role="alert" className="bg-inset px-4 pt-3 text-sm text-amber-300">
          {t('Autosave failed, probably because the code is too large. Keep a copy before you close this page.')}
        </p>
      )}
      {pasteError && (
        <p role="alert" className="bg-inset px-4 pt-3 text-sm text-amber-300">
          {IS_TOUCH
            ? t('The browser blocked clipboard access. Hold your finger on the text box below and choose Paste.')
            : t('The browser blocked clipboard access. Click the editor and press Ctrl+V instead.')}
        </p>
      )}

      <div id="source-content" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1">
        {tab !== 'code' && (
          <Suspense fallback={<p className="p-4 text-sm text-muted">{t('Loading…')}</p>}>
            {tab === 'quick' ? <QuickEdit /> : <LayersPanel />}
          </Suspense>
        )}
        {/* The editor stays on the page, so it still knows what can be undone. */}
        <div className={`h-full bg-inset ${tab === 'code' ? '' : 'hidden'}`}>
          {IS_TOUCH ? (
            <TouchEditor value={code} onChange={setCode} label={t('Code')} placeholder={t(PLACEHOLDER)} />
          ) : (
            <Suspense fallback={<p className="p-4 text-sm text-muted">{t('Loading the editor…')}</p>}>
              <CodeEditor
                ref={editorRef}
                value={code}
                onChange={setCode}
                label={t('Code')}
                placeholder={t(PLACEHOLDER)}
              />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  )
}
