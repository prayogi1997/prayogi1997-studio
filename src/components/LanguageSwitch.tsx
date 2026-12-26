import { type Language, setLanguage, t, useLanguage } from '../lib/i18n'

const LANGUAGES: { value: Language; label: string; name: string }[] = [
  { value: 'id', label: 'ID', name: 'Bahasa Indonesia' },
  { value: 'en', label: 'EN', name: 'English' },
]

export function LanguageSwitch({ className = '' }: { className?: string }) {
  const language = useLanguage()
  return (
    <div
      role="group"
      aria-label={t('Language')}
      className={`flex shrink-0 rounded-lg border border-line p-0.5 ${className}`}
    >
      {LANGUAGES.map(({ value, label, name }) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-label={name}
          title={name}
          aria-pressed={value === language}
          onClick={() => setLanguage(value)}
          className="h-8 rounded-md px-2 text-sm font-semibold text-muted transition-colors hover:text-ink aria-pressed:bg-raised aria-pressed:text-ink pointer-coarse:h-10 pointer-coarse:px-3"
        >
          {label}
        </button>
      ))}
    </div>
  )
}
