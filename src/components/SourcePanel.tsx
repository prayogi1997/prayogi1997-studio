import { Braces, ClipboardPaste, CodeXml, Hash, Trash2, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { type SourceTab, useSaveFailed, useStudioStore } from '../store/useStudioStore'
import { Segmented } from './Segmented'

const TABS = [
  { value: 'html', label: 'HTML', icon: <CodeXml className="size-4 text-orange-400 @max-[420px]:hidden" aria-hidden /> },
  { value: 'css', label: 'CSS', icon: <Hash className="size-4 text-sky-400 @max-[420px]:hidden" aria-hidden /> },
  { value: 'js', label: 'JavaScript', icon: <Braces className="size-4 text-yellow-300 @max-[420px]:hidden" aria-hidden /> },
] as const

const actionButton =
  'inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors enabled:hover:bg-raised disabled:opacity-50'

export function SourcePanel() {
  const activeTab = useStudioStore((s) => s.activeTab)
  const code = useStudioStore((s) => s.source[s.activeTab])
  const setActiveTab = useStudioStore((s) => s.setActiveTab)
  const setSource = useStudioStore((s) => s.setSource)

  const saveFailed = useSaveFailed()

  const gutterRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const [cleared, setCleared] = useState<Partial<Record<SourceTab, string>>>({})
  const [pasteError, setPasteError] = useState(false)

  const tabLabel = TABS.find((tab) => tab.value === activeTab)!.label
  const lineCount = code.split('\n').length
  const undoCode = code === '' ? cleared[activeTab] : undefined

  async function handlePaste() {
    const editor = editorRef.current
    if (!editor) return
    try {
      const text = await navigator.clipboard.readText()
      // The tab may have changed while the browser asked for permission.
      if (useStudioStore.getState().activeTab !== activeTab) return
      editor.setRangeText(text, editor.selectionStart, editor.selectionEnd, 'end')
      setSource(activeTab, editor.value)
      setPasteError(false)
    } catch {
      setPasteError(true)
    }
    editor.focus()
  }

  function handleClear() {
    setCleared({ ...cleared, [activeTab]: code })
    setSource(activeTab, '')
  }

  return (
    <section
      aria-label="Source code"
      className="@container flex h-[420px] min-w-0 flex-col lg:h-auto lg:min-h-0 lg:flex-1"
    >
      <div className="flex flex-wrap-reverse items-center justify-between border-b border-line px-1">
        <Segmented
          variant="tabs"
          label="Source file"
          options={TABS}
          value={activeTab}
          onChange={(tab) => {
            setActiveTab(tab)
            setPasteError(false)
          }}
        />
        <div className="flex gap-1">
          <button type="button" className={actionButton} onClick={handlePaste}>
            <ClipboardPaste className="size-4" aria-hidden />
            Paste
          </button>
          {undoCode ? (
            <button
              type="button"
              className={actionButton}
              onClick={() => setSource(activeTab, undoCode)}
            >
              <Undo2 className="size-4" aria-hidden />
              Undo clear
            </button>
          ) : (
            <button
              type="button"
              className={actionButton}
              disabled={code === ''}
              onClick={handleClear}
            >
              <Trash2 className="size-4" aria-hidden />
              Clear
            </button>
          )}
        </div>
      </div>

      {saveFailed && (
        <p role="alert" className="bg-inset px-4 pt-3 text-sm text-amber-300">
          Autosave failed, probably because the code is too large. Keep a copy before you close this
          page.
        </p>
      )}
      {pasteError && (
        <p role="alert" className="bg-inset px-4 pt-3 text-sm text-amber-300">
          The browser blocked clipboard access. Click the editor and press Ctrl+V instead.
        </p>
      )}

      {/* Plain textarea until Monaco Editor replaces it in STEP 2. */}
      <div key={activeTab} className="flex min-h-0 flex-1 bg-inset font-mono text-[13px] leading-5">
        <div
          ref={gutterRef}
          className="shrink-0 overflow-hidden pt-4 pl-4 text-right text-muted/70 select-none"
          aria-hidden
        >
          {/* Bottom padding keeps numbers aligned when the editor shows a horizontal scrollbar. */}
          <div className="min-w-5 pb-10 whitespace-pre">
            {Array.from({ length: lineCount }, (_, i) => i + 1).join('\n')}
          </div>
        </div>
        <textarea
          ref={editorRef}
          value={code}
          onChange={(event) => setSource(activeTab, event.target.value)}
          onScroll={(event) => {
            if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
          }}
          aria-label={`${tabLabel} code`}
          placeholder={`Type or paste ${tabLabel} here`}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          className="min-w-0 flex-1 resize-none p-4 text-ink -outline-offset-2 placeholder:text-muted"
        />
      </div>
    </section>
  )
}
