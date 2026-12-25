interface TouchEditorProps {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
}

/** A plain text box: selecting, pasting and typing work as everywhere else on a phone. */
export function TouchEditor({ value, onChange, label, placeholder }: TouchEditorProps) {
  return (
    <textarea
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
