import { ClipboardPaste, CodeXml, Trash2, Undo2 } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { useSaveFailed, useStudioStore } from '../store/useStudioStore'
import type { CodeEditorHandle } from './CodeEditor'

// The editor is large, so the rest of the app shows up first.
const CodeEditor = lazy(() => import('./CodeEditor'))

const actionButton =
  'inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors enabled:hover:bg-raised disabled:opacity-50'

export function SourcePanel() {
  const code = useStudioStore((s) => s.code)
  const setCode = useStudioStore((s) => s.setCode)
  const saveFailed = useSaveFailed()

  const editorRef = useRef<CodeEditorHandle>(null)
  const [cleared, setCleared] = useState('')
  const [pasteError, setPasteError] = useState(false)

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText()
      editorRef.current?.insert(text)
      setPasteError(false)
    } catch {
      setPasteError(true)
    }
  }

  function handleClear() {
    setCleared(code)
    setCode('')
  }

  return (
    <section
      aria-labelledby="source-code"
      className="flex h-[420px] min-w-0 flex-col lg:h-auto lg:min-h-0 lg:flex-1"
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line pr-2 pl-4">
        <h2 id="source-code" className="flex items-center gap-2 text-base font-semibold">
          <CodeXml className="size-4 text-cyan" aria-hidden />
          Code
        </h2>
        <div className="flex gap-1">
          <button type="button" className={actionButton} onClick={handlePaste}>
            <ClipboardPaste className="size-4" aria-hidden />
            Paste
          </button>
          {code === '' && cleared !== '' ? (
            <button type="button" className={actionButton} onClick={() => setCode(cleared)}>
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

      <div className="min-h-0 flex-1 bg-inset">
        <Suspense fallback={<p className="p-4 text-sm text-muted">Loading the editor…</p>}>
          <CodeEditor
            ref={editorRef}
            value={code}
            onChange={setCode}
            label="Code"
            placeholder="Paste an HTML page or a draw() script here"
          />
        </Suspense>
      </div>
    </section>
  )
}
