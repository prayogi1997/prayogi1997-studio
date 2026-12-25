import { ClipboardPaste, CodeXml, Trash2, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSaveFailed, useStudioStore } from '../store/useStudioStore'

const actionButton =
  'inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors enabled:hover:bg-raised disabled:opacity-50'

export function SourcePanel() {
  const code = useStudioStore((s) => s.code)
  const setCode = useStudioStore((s) => s.setCode)
  const saveFailed = useSaveFailed()

  const gutterRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const [cleared, setCleared] = useState('')
  const [pasteError, setPasteError] = useState(false)

  const lineCount = code.split('\n').length

  async function handlePaste() {
    const editor = editorRef.current
    if (!editor) return
    try {
      const text = await navigator.clipboard.readText()
      editor.setRangeText(text, editor.selectionStart, editor.selectionEnd, 'end')
      setCode(editor.value)
      setPasteError(false)
    } catch {
      setPasteError(true)
    }
    editor.focus()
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

      {/* Plain textarea until Monaco Editor replaces it. */}
      <div className="group flex min-h-0 flex-1 bg-inset font-mono text-[13px] leading-5">
        <div
          ref={gutterRef}
          className="shrink-0 overflow-hidden pt-4 pl-4 text-right text-muted/70 transition-colors select-none group-focus-within:text-ink"
          aria-hidden
        >
          {/* Bottom padding keeps numbers aligned when the editor shows a horizontal scrollbar. */}
          <div className="min-w-5 pb-10 whitespace-pre">
            {Array.from({ length: lineCount }, (_, i) => i + 1).join('\n')}
          </div>
        </div>
        {/* No focus ring: the caret and the brighter line numbers show focus. */}
        <textarea
          ref={editorRef}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          onScroll={(event) => {
            if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop
          }}
          aria-labelledby="source-code"
          placeholder="Paste an HTML page or a draw() script here"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          className="min-w-0 flex-1 resize-none p-4 text-ink caret-cyan outline-none placeholder:text-muted"
        />
      </div>
    </section>
  )
}
