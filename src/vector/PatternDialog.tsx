import { Download, Shuffle } from 'lucide-react'
import { type ReactNode, useDeferredValue, useMemo, useRef, useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Segmented } from '../components/Segmented'
import { t, tr } from '../lib/i18n'
import { saveVector } from './download'
import { applyEdits } from './edits'
import { DEFAULT_PATTERN, makePattern, type PatternOptions } from './pattern'
import { useImages } from './SheetDialog'
import { boxOf, withoutBackdrop } from './shapes'
import { type Drawing, findDrawings } from './splitSheet'
import { type Picture, useVectorStore } from './useVectorStore'
import { around } from '../scene/groupShapes'

const LAYOUTS = [
  { value: 'grid', label: 'Grid' },
  { value: 'brick', label: 'Bricks' },
  { value: 'scattered', label: 'Scattered' },
] as const
const COLUMNS = [2, 3, 4, 6, 8].map((value) => ({ value, label: String(value) }))
/** Every shape is written once per copy, and Adobe Stock takes at most 45 MB. */
const MAX_SHAPES = 40_000

const button =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-40 pointer-coarse:h-11'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm text-muted">
      {tr(label)}
      {children}
    </div>
  )
}

/** The whole picture without its background, or every drawing in it. */
function readDrawings({ result, edits }: Picture, isSheet: boolean): Drawing[] {
  const { parts, picture } = result!
  const shapes = applyEdits(parts, edits)
  if (isSheet) return findDrawings(shapes, picture.width, picture.height, 0.015)
  const own = withoutBackdrop(shapes, picture.width, picture.height)
  return own.length ? [{ shapes: own, box: around(own.map(boxOf)) }] : []
}

export function PatternDialog({ picture, onClose }: { picture: Picture; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const ready = useVectorStore((s) => s.pictures).filter(({ result }) => result)
  const [ids, setIds] = useState([picture.id])
  const [isSheet, setIsSheet] = useState(false)
  const [options, setOptions] = useState<PatternOptions>(DEFAULT_PATTERN)
  const update = (patch: Partial<PatternOptions>) => setOptions((old) => ({ ...old, ...patch }))
  const { layout, columns, size, turn, background } = options

  const drawings = useMemo(
    () => ready.filter(({ id }) => ids.includes(id)).flatMap((other) => readDrawings(other, isSheet)),
    // The list is new after every change in the store, but what is in it is not.
    [ids, isSheet, ...ready.map(({ result }) => result)],
  )
  const wanted = useDeferredValue(options)
  const files = useMemo(() => {
    const average = drawings.reduce((sum, { shapes }) => sum + shapes.length, 0) / (drawings.length || 1)
    if (!drawings.length || average * wanted.columns ** 2 > MAX_SHAPES) return []
    return [makePattern(drawings, wanted)]
  }, [drawings, wanted])
  const [image] = useImages(files)
  const name = `${picture.name}-pattern`

  return (
    <Dialog ref={ref} title={t('Seamless pattern')} onClose={onClose}>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {/* Four tiles, so a seam would show. */}
          <div
            role="img"
            aria-label={t('The pattern, repeated')}
            className="aspect-square w-full rounded-lg border border-line bg-[#8b97ad]"
            style={image ? { backgroundImage: `url("${image}")`, backgroundSize: '50% 50%' } : undefined}
          />
          <p className="mt-2 text-sm text-muted">{t('You see the tile four times. The file holds it once.')}</p>
        </div>
        <div className="flex flex-col gap-4">
          {ready.length > 1 && (
            <Field label="Pictures">
              <div className="flex flex-wrap gap-2">
                {ready.map(({ id, name, traced }) => (
                  <label key={id} title={name} className="relative cursor-pointer rounded-lg border border-line bg-[#6d7f9c] has-checked:border-cyan has-checked:ring-2 has-checked:ring-cyan">
                    <input
                      type="checkbox"
                      aria-label={name}
                      checked={ids.includes(id)}
                      onChange={() => setIds(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id])}
                      className="absolute top-1 left-1 accent-cyan"
                    />
                    <img src={traced} alt="" className="size-14 object-contain" />
                  </label>
                ))}
              </div>
            </Field>
          )}
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={isSheet} onChange={(event) => setIsSheet(event.target.checked)} className="size-4 accent-cyan" />
            {t('Use every drawing in the picture separately')}
          </label>
          <Field label="Arrangement">
            <Segmented label={t('Arrangement')} options={LAYOUTS} value={layout} onChange={(value) => update({ layout: value })} />
          </Field>
          <Field label="Drawings side by side">
            <Segmented label={t('Drawings side by side')} options={COLUMNS} value={columns} onChange={(value) => update({ columns: value })} />
          </Field>
          <label className="flex flex-col gap-1.5 text-sm text-muted">
            {t('Size of the drawings')}
            <input type="range" min={0.3} max={1} step={0.05} value={size} onChange={(event) => update({ size: event.target.valueAsNumber })} className="accent-cyan" />
          </label>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={turn} onChange={(event) => update({ turn: event.target.checked })} className="size-4 accent-cyan" />
            {t('Turn the drawings')}
          </label>
          <Field label="Background">
            <div className="flex gap-3">
              <input
                type="color"
                aria-label={t('Background color')}
                value={background ?? '#ffffff'}
                onChange={(event) => update({ background: event.target.value })}
                className="h-9 w-16 cursor-pointer rounded-lg border border-line bg-inset p-1 pointer-coarse:h-11"
              />
              <button type="button" disabled={!background} onClick={() => update({ background: null })} className={button}>
                {t('None')}
              </button>
            </div>
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={layout !== 'scattered' && !turn} onClick={() => update({ seed: options.seed + 1 })} className={button}>
              <Shuffle className="size-4" aria-hidden />
              {t('Shuffle')}
            </button>
            {(['eps', 'svg'] as const).map((format) => (
              <button
                key={format}
                type="button"
                disabled={!files.length}
                aria-label={t('Download {name}', { name: `pattern ${format.toUpperCase()}` })}
                onClick={() => saveVector({ ...files[0], name }, format)}
                className={button}
              >
                <Download className="size-4 text-emerald-300" aria-hidden />
                {format.toUpperCase()}
              </button>
            ))}
          </div>
          {!files.length && (
            <p role="alert" className="text-sm text-amber-300">
              {drawings.length
                ? t('This picture has too many shapes for so many copies. Choose fewer drawings side by side.')
                : t('No drawings were found on the background.')}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
