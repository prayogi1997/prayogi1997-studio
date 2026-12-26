import { Bookmark, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { t } from '../lib/i18n'
import { isPresetActive, PRESETS, usePresetStore } from '../store/usePresetStore'
import { useStudioStore } from '../store/useStudioStore'

const button =
  'inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:min-h-11'

/** Sets everything except the duration at once. */
export function PresetField() {
  const settings = useStudioStore((s) => s.settings)
  const updateSettings = useStudioStore((s) => s.updateSettings)
  const { own, add, remove } = usePresetStore()
  const [name, setName] = useState<string | null>(null)
  const active = [...own, ...PRESETS].find((preset) => isPresetActive(preset, settings))
  const isOwn = active && own.includes(active)

  function handleSave(event: FormEvent) {
    event.preventDefault()
    if (!name?.trim()) return
    add(name.trim(), settings)
    setName(null)
  }

  if (name !== null) {
    return (
      <form onSubmit={handleSave} className="flex gap-2">
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          aria-label={t('Name of the preset')}
          placeholder={t('Name of the preset')}
          className="min-w-0 flex-1 rounded-lg border border-line bg-inset px-3 text-sm placeholder:text-muted pointer-coarse:text-base"
        />
        <button type="submit" disabled={!name.trim()} className={button}>
          {t('Save preset')}
        </button>
        <button type="button" onClick={() => setName(null)} className={button}>
          {t('Cancel')}
        </button>
      </form>
    )
  }

  return (
    <div className="flex gap-2">
      <select
        aria-label={t('Export preset')}
        value={active?.id ?? ''}
        onChange={(event) => {
          const chosen = [...own, ...PRESETS].find(({ id }) => id === event.target.value)
          if (chosen) updateSettings(chosen.settings)
        }}
        className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-inset px-3 text-sm pointer-coarse:h-11 pointer-coarse:text-base"
      >
        <option value="" disabled>
          {t('Own settings')}
        </option>
        {PRESETS.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.name}
          </option>
        ))}
        {own.length > 0 && (
          <optgroup label={t('Your presets')}>
            {own.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {isOwn ? (
        <button
          type="button"
          aria-label={t('Delete {name}', { name: active.name })}
          title={t('Delete {name}', { name: active.name })}
          onClick={() => remove(active.id)}
          className={button}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      ) : (
        <button type="button" disabled={!!active} onClick={() => setName('')} className={button}>
          <Bookmark className="size-4" aria-hidden />
          {t('Save preset')}
        </button>
      )}
    </div>
  )
}
