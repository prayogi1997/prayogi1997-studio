import { type ReactNode, useId } from 'react'
import { tr } from '../lib/i18n'

interface SegmentedProps<T extends string | number> {
  label: string
  options: readonly { value: T; label: string; icon?: ReactNode }[]
  value: T
  onChange: (value: T) => void
  /** `cards` stacks a large icon over the label. */
  variant?: 'choice' | 'cards'
  disabled?: boolean
}

const boxed =
  'flex-1 rounded-lg border border-line text-sm text-muted hover:text-ink has-checked:border-cyan has-checked:bg-cyan/10 has-checked:font-semibold has-checked:text-ink'

const styles = {
  choice: { group: 'flex gap-2', option: `${boxed} px-2 py-1.5 pointer-coarse:py-3` },
  cards: { group: 'flex flex-1 gap-2', option: `${boxed} flex-col px-2 py-3` },
}

/** Single-choice control built on native radios, so arrow keys work. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  variant = 'choice',
  disabled = false,
}: SegmentedProps<T>) {
  const name = useId()

  return (
    <div role="radiogroup" aria-label={label} className={`${styles[variant].group} ${disabled ? 'opacity-45' : ''}`}>
      {options.map((option) => (
        <label
          key={option.value}
          className={`relative flex items-center justify-center gap-2 leading-5 whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cyan ${styles[variant].option}`}
        >
          <input
            type="radio"
            name={name}
            disabled={disabled}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.icon}
          {tr(option.label)}
        </label>
      ))}
    </div>
  )
}
