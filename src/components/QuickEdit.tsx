import { Palette } from 'lucide-react'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { applyBrand, type BrandKit } from '../lib/brand'
import { changeFields, type Field, type FieldKind, findFields } from '../lib/codeFields'
import { FONT_NAMES } from '../lib/fontNames'
import { t } from '../lib/i18n'
import { isDrawScript } from '../lib/previewDocument'
import { readSpeed, SPEEDS, writeSpeed } from '../lib/speed'
import { MAX_DURATION, MIN_DURATION } from '../lib/video'
import { useChosenKit } from '../store/useBrandStore'
import { useStudioStore } from '../store/useStudioStore'
import { BrandKitDialog } from './BrandKitDialog'
import { Segmented } from './Segmented'

/** Of each kind. More would make the page slow, and nobody would find anything. */
const MAX_SHOWN = 60
const SPEED_OPTIONS = SPEEDS.map((value) => ({ value: value as number, label: `${value}x` }))

const box =
  'h-9 min-w-0 flex-1 rounded-lg border border-line bg-inset px-3 text-sm pointer-coarse:h-11 pointer-coarse:text-base'
const heading = 'text-sm font-semibold'
const row = 'flex items-center gap-3 text-sm'

/** `fields` is null when the code has a mistake that makes it unreadable. */
function read(code: string): { code: string; fields: Field[] | null } {
  try {
    return { code, fields: findFields(code, isDrawScript(code)) }
  } catch {
    return { code, fields: null }
  }
}

const RowName = ({ children }: { children: string }) => (
  <span className="w-20 shrink-0 sm:w-24 truncate text-muted" title={children}>
    {children}
  </span>
)

function SpeedField({ code }: { code: string }) {
  const { setCode, updateSettings } = useStudioStore.getState()
  const duration = useStudioStore((s) => s.settings.duration)
  const ref = useRef<HTMLElement>(null)
  const current = readSpeed(code)
  const fitting =
    current?.length &&
    Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.ceil(current.length / current.speed)))

  function change(speed: number) {
    flushSync(() => setCode(writeSpeed(code, isDrawScript(code), speed, duration)))
    // At the normal speed the animation needs its own length again.
    if (speed === 1 && current?.length) updateSettings({ duration: current.length })
    ref.current?.scrollIntoView({ block: 'nearest' }) // the advice may be below the edge
  }

  return (
    <section ref={ref} className="flex scroll-my-4 flex-col gap-2.5">
      <h3 className={heading}>{t('Speed')}</h3>
      <Segmented
        label={t('Speed')}
        options={SPEED_OPTIONS}
        value={current?.speed ?? 1}
        onChange={change}
      />
      {!!fitting && fitting !== duration && (
        <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
          {fitting > duration
            ? t('The end of the animation is cut off.')
            : t('The animation is over before the video ends.')}
          <button
            type="button"
            onClick={() => updateSettings({ duration: fitting })}
            className="min-h-9 font-semibold text-cyan underline pointer-coarse:min-h-11"
          >
            {t('Use {n} seconds', { n: fitting })}
          </button>
        </p>
      )}
    </section>
  )
}

export function QuickEdit() {
  const code = useStudioStore((s) => s.code)
  const setCode = useStudioStore((s) => s.setCode)
  const openProject = useStudioStore((s) => s.openProject)
  const kit = useChosenKit()
  const [showKits, setShowKits] = useState(false)
  // The code is read again only when it was changed elsewhere. During a change here the fields move
  // along, so a color that is equal to another one for a moment does not become one with it.
  const found = useRef<ReturnType<typeof read>>(null)
  if (found.current?.code !== code) found.current = read(code)
  const { fields } = found.current!

  function change(id: string, value: string) {
    if (!fields) return
    found.current = changeFields(code, fields, new Map([[id, value]]))
    setCode(found.current.code)
  }

  function apply(chosen: BrandKit) {
    if (fields) openProject(applyBrand(code, fields, chosen), {}, useStudioStore.getState().name)
  }

  const group = (kind: FieldKind, name: string) =>
    (fields ?? [])
      .filter((field) => field.kind === kind)
      .map((field, i) => ({ ...field, name: field.label || `${name} ${i + 1}` }))
  const texts = group('text', t('Text'))
  const colors = group('color', t('Color'))
  const fonts = group('font', t('Font'))
  const fontNames: string[] = [
    ...new Set([...(kit ? [kit.titleFont, kit.textFont] : []), ...FONT_NAMES]),
  ]
  const more = (list: unknown[]) =>
    list.length > MAX_SHOWN && (
      <p className="text-sm text-muted">
        {t('Only the first {n} are shown. Change the others in the Code tab.', { n: MAX_SHOWN })}
      </p>
    )

  if (!code.trim()) {
    return (
      <p className="p-4 text-sm text-muted">
        {t('Open a template or paste code first. Its texts and colors appear here.')}
      </p>
    )
  }

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-4">
      {!fields && (
        <p role="alert" className="text-sm text-amber-300">
          {t('The code has a mistake, so it cannot be read. Repair it in the Code tab first.')}
        </p>
      )}
      {fields?.length === 0 && (
        <p className="text-sm text-muted">
          {t('No texts, colors or fonts were found. Change them in the Code tab.')}
        </p>
      )}

      {texts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h3 className={heading}>{t('Texts')}</h3>
          {texts.slice(0, MAX_SHOWN).map(({ id, name, value }) => (
            <label key={id} className={row}>
              <RowName>{name}</RowName>
              <input value={value} onChange={(event) => change(id, event.target.value)} className={box} />
            </label>
          ))}
          {more(texts)}
        </section>
      )}

      {colors.length + fonts.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <h3 className={heading}>{t('Colors and fonts')}</h3>
            <button
              type="button"
              onClick={() => setShowKits(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors hover:bg-raised pointer-coarse:h-11"
            >
              <Palette className="size-4 text-cyan" aria-hidden />
              {t('Brand kit')}
            </button>
          </div>
          {colors.slice(0, MAX_SHOWN).map(({ id, name, value }) => (
            <div key={id} className={row}>
              <label className="flex cursor-pointer items-center gap-3">
                <RowName>{name}</RowName>
                <input
                  type="color"
                  value={value}
                  onChange={(event) => change(id, event.target.value)}
                  className="h-9 w-14 shrink-0 cursor-pointer rounded-lg border border-line bg-inset p-1 pointer-coarse:h-11"
                />
              </label>
              {kit?.colors.length ? (
                <div role="group" aria-label={`${name}, ${kit.name}`} className="flex flex-wrap gap-1.5 pointer-coarse:gap-1">
                  {kit.colors.map((color, i) => (
                    <button
                      key={i}
                      type="button"
                      aria-label={color}
                      aria-pressed={color === value}
                      onClick={() => change(id, color)}
                      className="size-6 rounded-full border border-line outline-offset-1 outline-cyan aria-pressed:outline-2 pointer-coarse:size-8"
                      style={{ background: color }}
                    />
                  ))}
                </div>
              ) : (
                <span className="text-muted">{value}</span>
              )}
            </div>
          ))}
          {more(colors)}
          {fonts.slice(0, MAX_SHOWN).map(({ id, name, value }) => (
            <label key={id} className={row}>
              <RowName>{name}</RowName>
              <select value={value} onChange={(event) => change(id, event.target.value)} className={box}>
                {!fontNames.includes(value) && <option>{value}</option>}
                {fontNames.map((font) => (
                  <option key={font}>{font}</option>
                ))}
              </select>
            </label>
          ))}
        </section>
      )}

      <SpeedField code={code} />
      {showKits && (
        <BrandKitDialog
          codeColors={[...new Set(colors.map(({ value }) => value))]}
          onApply={colors.length + fonts.length > 0 ? apply : undefined}
          onClose={() => setShowKits(false)}
        />
      )}
    </div>
  )
}
