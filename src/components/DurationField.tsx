import { useState } from 'react'
import { DURATION_PRESETS, MAX_DURATION, MIN_DURATION } from '../lib/video'
import { Segmented } from './Segmented'

const PRESETS = DURATION_PRESETS.map((value) => ({ value, label: `${value}s` }))

interface DurationFieldProps {
  value: number
  onChange: (seconds: number) => void
}

export function DurationField({ value, onChange }: DurationFieldProps) {
  // Holds what is being typed, which may be empty or out of range for a moment.
  const [draft, setDraft] = useState<string | null>(null)
  const isCustom = !DURATION_PRESETS.some((preset) => preset === value)

  function handleType(text: string) {
    const digits = text.replace(/\D/g, '')
    setDraft(digits)
    const seconds = Number(digits)
    if (seconds >= MIN_DURATION && seconds <= MAX_DURATION) onChange(seconds)
  }

  function handleBlur() {
    if (draft) onChange(Math.min(MAX_DURATION, Math.max(MIN_DURATION, Number(draft))))
    setDraft(null)
  }

  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <Segmented label="Duration presets" options={PRESETS} value={value} onChange={onChange} />
      </div>
      <label
        title={`Any length from ${MIN_DURATION} to ${MAX_DURATION} seconds`}
        className={`flex w-20 shrink-0 cursor-text items-center gap-1 rounded-lg border bg-inset px-2.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cyan ${
          isCustom ? 'border-cyan' : 'border-line'
        }`}
      >
        <input
          type="text"
          inputMode="numeric"
          maxLength={3}
          aria-label={`Custom duration in seconds, ${MIN_DURATION} to ${MAX_DURATION}`}
          value={draft ?? value}
          onChange={(event) => handleType(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={handleBlur}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          className="w-full min-w-0 text-right font-semibold tabular-nums outline-none"
        />
        <span className="text-muted">sec</span>
      </label>
    </div>
  )
}
