import type { ReactNode } from 'react'
import { Segmented } from '../components/Segmented'
import { type Artboard, COLOR_COUNTS } from './options'
import { updateOptions, useVectorStore } from './useVectorStore'
import { t, tr } from '../lib/i18n'

const COLORS = COLOR_COUNTS.map((value) => ({ value, label: String(value) }))
const DETAILS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
] as const
const GRADIENTS = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'flat', label: 'Flat colors' },
] as const
const BACKGROUNDS = [
  { value: 'keep', label: 'Keep' },
  { value: 'outside', label: 'Remove outside' },
  { value: 'all', label: 'Remove all' },
] as const
const BACKGROUND_HINTS = {
  keep: 'The background color stays.',
  outside: 'The same color inside a frame, letters or shapes stays.',
  all: 'The background color also disappears inside frames, letters and shapes.',
}
const COLOR_MODES = [
  { value: 'full', label: 'Full color' },
  { value: 'single', label: 'One color' },
] as const
const ARTBOARDS: { value: Artboard; label: string }[] = [
  { value: 'original', label: 'Same as picture' },
  { value: 'square', label: 'Square' },
  { value: 'landscape', label: 'Landscape 4:3' },
  { value: 'portrait', label: 'Portrait 3:4' },
]

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-muted">{tr(label)}</span>
      {children}
      {hint && <p className="text-sm text-muted">{tr(hint)}</p>}
    </div>
  )
}

export function VectorSettings() {
  const options = useVectorStore((s) => s.options)
  const { singleColor } = options
  const background = !options.removeBackground ? 'keep' : options.clearHoles ? 'all' : 'outside'

  return (
    <section aria-labelledby="vector-output" className="flex flex-col gap-5 p-4">
      <div>
        <h2 id="vector-output" className="text-base font-semibold">
          {t('Vector output')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('Changes apply to all pictures right away.')}</p>
      </div>
      <Field label="Color mode">
        <Segmented
          label={t('Color mode')}
          options={COLOR_MODES}
          value={singleColor ? 'single' : 'full'}
          onChange={(mode) => updateOptions({ singleColor: mode === 'single' ? '#000000' : null })}
        />
      </Field>
      {singleColor ? (
        <label className="flex items-center gap-3 text-sm">
          <input
            type="color"
            value={singleColor}
            onChange={(event) => updateOptions({ singleColor: event.target.value })}
            className="h-10 w-16 cursor-pointer rounded-lg border border-line bg-inset p-1"
          />
          {t('Color of the silhouette')}
        </label>
      ) : (
        <Field label="Most colors to use" hint="Fewer colors give simpler shapes.">
          <Segmented
            label={t('Most colors to use')}
            options={COLORS}
            value={options.colors}
            onChange={(colors) => updateOptions({ colors })}
          />
        </Field>
      )}
      {!singleColor && (
        <Field
          label="Gradients"
          hint={
            options.gradients
              ? 'Soft color changes stay soft.'
              : 'Soft color changes become visible steps. Choose Smooth to keep them soft.'
          }
        >
          <Segmented
            label={t('Gradients')}
            options={GRADIENTS}
            value={options.gradients ? 'smooth' : 'flat'}
            onChange={(value) => updateOptions({ gradients: value === 'smooth' })}
          />
        </Field>
      )}
      <Field label="Detail" hint="Low also removes small spots.">
        <Segmented
          label={t('Detail')}
          options={DETAILS}
          value={options.detail}
          onChange={(detail) => updateOptions({ detail })}
        />
      </Field>
      <Field label="Background" hint={BACKGROUND_HINTS[background]}>
        <Segmented
          label={t('Background')}
          options={BACKGROUNDS}
          value={background}
          onChange={(value) =>
            updateOptions({ removeBackground: value !== 'keep', clearHoles: value === 'all' })
          }
        />
      </Field>
      <Field label="Artboard" hint="Always 16 megapixels, enough for Shutterstock and Adobe Stock.">
        <select
          aria-label={t('Artboard')}
          value={options.artboard}
          onChange={(event) => updateOptions({ artboard: event.target.value as Artboard })}
          className="h-10 rounded-lg border border-line bg-inset px-3 text-sm pointer-coarse:h-12 pointer-coarse:text-base"
        >
          {ARTBOARDS.map(({ value, label }) => (
            <option key={value} value={value}>
              {tr(label)}
            </option>
          ))}
        </select>
      </Field>
    </section>
  )
}
