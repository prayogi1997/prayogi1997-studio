import { useEffect, useRef } from 'react'
import { onShowLine } from '../lib/editorLine'

const LINE_HEIGHT = 24

interface TouchEditorProps {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
}

/** A plain text box: selecting, pasting and typing work as everywhere else on a phone. */
export function TouchEditor({ value, onChange, label, placeholder }: TouchEditorProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(
    () =>
      onShowLine((line) => {
        const area = ref.current!
        const before = area.value.split('\n').slice(0, line - 1)
        const start = before.reduce((sum, text) => sum + text.length + 1, 0)
        const end = area.value.indexOf('\n', start)
        area.focus()
        area.setSelectionRange(start, end === -1 ? area.value.length : end)
        area.scrollTop = Math.max(0, (line - 4) * LINE_HEIGHT)
        area.scrollLeft = 0
        area.scrollIntoView({ block: 'center' })
      }),
    [],
  )
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      autoComplete="off"
      wrap="off"
      // Smaller letters make an iPhone zoom in.
      className="block size-full resize-none bg-inset p-4 font-mono text-base leading-6 outline-none placeholder:font-sans placeholder:text-muted focus-visible:ring-2 focus-visible:ring-cyan focus-visible:ring-inset"
    />
  )
}
