import { type ReactNode, useId } from 'react'

interface SegmentedProps<T extends string | number> {
  label: string
  options: readonly { value: T; label: string; icon?: ReactNode }[]
  value: T
  onChange: (value: T) => void
  /** `tabs` sits above an editor, `cards` stacks a large icon over the label. */
  variant?: 'choice' | 'tabs' | 'cards'
}

const boxed =
  'flex-1 rounded-lg border border-line text-sm text-muted hover:text-ink has-checked:border-cyan has-checked:bg-cyan/10 has-checked:font-semibold has-checked:text-ink'

const styles = {
  choice: { group: 'flex gap-2', option: `${boxed} px-2 py-1.5` },
  cards: { group: 'flex flex-1 gap-2', option: `${boxed} flex-col px-2 py-3` },
  tabs: {
    group: 'flex',
    option:
      'border-b-2 border-transparent px-3 py-3 text-[15px] text-muted hover:text-ink has-checked:border-cyan has-checked:font-semibold has-checked:text-ink',
  },
}

/** Single-choice control built on native radios, so arrow keys work. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  variant = 'choice',
}: SegmentedProps<T>) {
  const name = useId()

  return (
    <div role="radiogroup" aria-label={label} className={styles[variant].group}>
      {options.map((option) => (
        <label
          key={option.value}
          className={`relative flex cursor-pointer items-center justify-center gap-2 leading-5 whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cyan ${styles[variant].option}`}
        >
          <input
            type="radio"
            name={name}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.icon}
          {option.label}
        </label>
      ))}
    </div>
  )
}
