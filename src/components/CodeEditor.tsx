import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'
import { onShowLine } from '../lib/editorLine'
import { monaco } from '../lib/monaco'
import { isDrawScript } from '../lib/previewDocument'

export interface CodeEditorHandle {
  /** Replaces the selection, or inserts at the caret. */
  insert: (text: string) => void
}

interface CodeEditorProps {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
  ref?: Ref<CodeEditorHandle>
}

const normalize = (text: string) => text.replace(/\r\n?/g, '\n')

export default function CodeEditor({ value, onChange, label, placeholder, ref }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor>(undefined)
  const latest = useRef({ value, onChange })
  latest.current = { value, onChange }

  useEffect(() => {
    const model = monaco.editor.createModel(normalize(latest.current.value), 'html')
    model.setEOL(monaco.editor.EndOfLineSequence.LF)
    const editor = monaco.editor.create(hostRef.current!, {
      model,
      theme: 'studio',
      ariaLabel: label,
      placeholder,
      automaticLayout: true,
      fixedOverflowWidgets: true,
      fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--font-mono'),
      fontSize: 13,
      lineHeight: 20,
      lineNumbersMinChars: 3,
      minimap: { enabled: false },
      overviewRulerLanes: 0,
      padding: { top: 14, bottom: 14 },
      scrollBeyondLastLine: false,
      stickyScroll: { enabled: false },
      tabSize: 2,
      unicodeHighlight: { ambiguousCharacters: false }, // no boxes around dashes in text
    })
    editorRef.current = editor
    const listener = model.onDidChangeContent(() => latest.current.onChange(model.getValue()))
    const stopShowing = onShowLine((line) => {
      const row = Math.min(line, model.getLineCount())
      editor.layout() // it may have been hidden until now
      editor.revealLineInCenter(row)
      editor.setSelection(new monaco.Range(row, 1, row, model.getLineMaxColumn(row)))
      editor.focus()
    })
    return () => {
      stopShowing()
      listener.dispose()
      editor.dispose()
      model.dispose()
    }
  }, [label, placeholder])

  // Changes from outside, such as Clear. Applied as an edit, so Ctrl+Z still works.
  useEffect(() => {
    const model = editorRef.current?.getModel()
    if (!model) return
    const text = normalize(value)
    if (text !== model.getValue()) {
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null)
    }
    monaco.editor.setModelLanguage(model, isDrawScript(text) ? 'javascript' : 'html')
  }, [value])

  useImperativeHandle(ref, () => ({
    insert(text) {
      const editor = editorRef.current
      if (!editor) return
      editor.pushUndoStop()
      editor.executeEdits('paste', [
        { range: editor.getSelection()!, text: normalize(text), forceMoveMarkers: true },
      ])
      editor.pushUndoStop()
      editor.focus()
    },
  }))

  return <div ref={hostRef} className="size-full" />
}
