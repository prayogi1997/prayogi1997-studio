import { CopyCheck, LoaderCircle, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { applyBrand } from '../lib/brand'
import { changeFields, type Field, findFields } from '../lib/codeFields'
import { comparePrints, type Print, PRINT_SIZE, readPrint } from '../lib/compareStills'
import { t, trError } from '../lib/i18n'
import { isDrawScript } from '../lib/previewDocument'
import { readStill, takeStills } from '../lib/stills'
import type { AspectRatio } from '../lib/video'
import { useBrandStore } from '../store/useBrandStore'
import { queueRender } from '../store/useRenderStore'
import { getVideoName, useStudioStore } from '../store/useStudioStore'
import { Dialog } from './Dialog'

const MAX_VARIATIONS = 30
const MAX_NAME = 100
const RATIOS: AspectRatio[] = ['16:9', '9:16']

interface Variation {
  key: string
  name: string
  code: string
  aspectRatio: AspectRatio
}
interface Look {
  url: string
  print: Print
}

const button =
  'inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 transition enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:h-11'
const chip =
  'flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm has-checked:border-cyan has-checked:bg-cyan/10 pointer-coarse:py-3'

function readFields(code: string): Field[] {
  try {
    return findFields(code, isDrawScript(code))
  } catch {
    return [] // then only the ratio can vary
  }
}

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item]

/** Renders one animation in several colors, texts and shapes. */
export function VariationsDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [{ code, settings }] = useState(useStudioStore.getState)
  const kits = useBrandStore((s) => s.kits)
  const fields = useMemo(() => readFields(code), [code])
  const texts = fields.filter(({ kind }) => kind === 'text')

  const [colors, setColors] = useState<string[]>(['']) // '' is as it is now
  const [ratios, setRatios] = useState<AspectRatio[]>([settings.aspectRatio])
  const [textId, setTextId] = useState(texts[0]?.id ?? '')
  const [lines, setLines] = useState('')
  const [left, setLeft] = useState<string[]>([])
  const [looks, setLooks] = useState<ReadonlyMap<string, Look>>(new Map())
  const [isChecking, setIsChecking] = useState(false)
  const [error, setError] = useState('')

  const all = useMemo(() => {
    const base = getVideoName() ?? 'video'
    const wanted = [...new Set(lines.split('\n').map((line) => line.trim()).filter(Boolean))]
    const variations: Variation[] = []
    for (const text of wanted.length && textId ? wanted : [null]) {
      const changed = text === null ? { code, fields } : changeFields(code, fields, new Map([[textId, text]]))
      for (const kitId of colors) {
        const kit = kits.find(({ id }) => id === kitId)
        if (kitId && !kit) continue
        const colored = kit ? applyBrand(changed.code, changed.fields, kit) : changed.code
        for (const aspectRatio of ratios) {
          const parts = [text, kit?.name, ratios.length > 1 ? aspectRatio.replace(':', 'x') : null]
          const name = [base, ...parts.filter(Boolean)].join(' ').slice(0, MAX_NAME)
          variations.push({ key: JSON.stringify([text, kitId, aspectRatio]), name, code: colored, aspectRatio })
        }
      }
    }
    return variations
  }, [code, fields, kits, colors, ratios, textId, lines])
  const variations = all.slice(0, MAX_VARIATIONS)
  const chosen = variations.filter(({ key }) => !left.includes(key))

  const run = useRef(0)
  const pictures = useRef<string[]>([])
  const forget = () => {
    pictures.current.forEach((url) => URL.revokeObjectURL(url))
    pictures.current = []
  }
  // Pictures of other choices would be wrong.
  useEffect(() => {
    setLooks(new Map())
    return () => {
      run.current++
      setIsChecking(false)
      forget()
    }
  }, [all])

  async function check() {
    const number = ++run.current
    setIsChecking(true)
    setError('')
    forget()
    setLooks(new Map())
    try {
      const middle = Math.floor((settings.duration * settings.fps) / 2)
      for (const { key, code, aspectRatio } of variations) {
        const [still] = await takeStills(code, { ...settings, aspectRatio }, [middle], 320)
        const print = readPrint(await readStill(still, PRINT_SIZE, PRINT_SIZE))
        if (number !== run.current) return
        const url = URL.createObjectURL(still)
        pictures.current.push(url)
        setLooks((old) => new Map(old).set(key, { url, print }))
      }
    } catch (reason) {
      if (number === run.current) setError(reason instanceof Error ? reason.message : String(reason))
    }
    if (number === run.current) setIsChecking(false)
  }

  /** The first earlier variation of the same shape that looks alike. */
  function findTwin(index: number) {
    const { key, aspectRatio } = variations[index]
    const look = looks.get(key)
    if (!look || left.includes(key)) return
    for (const other of variations.slice(0, index)) {
      const otherLook = looks.get(other.key)
      if (!otherLook || left.includes(other.key) || other.aspectRatio !== aspectRatio) continue
      const kind = comparePrints(look.print, otherLook.print)
      if (kind) return { kind, name: other.name }
    }
  }

  async function render() {
    for (const { name, code, aspectRatio } of chosen) {
      if (!(await queueRender({ name, code, settings: { ...settings, aspectRatio } }))) break
    }
    ref.current?.close()
  }

  return (
    <Dialog ref={ref} title={t('Render variations')} onClose={onClose}>
      <div className="grid gap-5 md:grid-cols-2">
        <fieldset>
          <legend className="mb-2 font-semibold">{t('Colors')}</legend>
          <div className="flex flex-wrap gap-2">
            {[{ id: '', name: t('As it is now'), colors: [] as string[] }, ...kits].map(({ id, name, colors: palette }) => (
              <label key={id} className={chip}>
                <input type="checkbox" checked={colors.includes(id)} onChange={() => setColors(toggle(colors, id))} className="accent-cyan" />
                {name}
                <span className="flex" aria-hidden>
                  {palette.slice(0, 4).map((color, i) => (
                    <span key={i} className="size-3.5" style={{ background: color }} />
                  ))}
                </span>
              </label>
            ))}
          </div>
          {!kits.length && (
            <p className="mt-2 text-sm text-muted">{t('Make brand kits under Quick edit to get other colors here.')}</p>
          )}
        </fieldset>
        <fieldset>
          <legend className="mb-2 font-semibold">{t('Aspect ratio')}</legend>
          <div className="flex gap-2">
            {RATIOS.map((ratio) => (
              <label key={ratio} className={chip}>
                <input type="checkbox" checked={ratios.includes(ratio)} onChange={() => setRatios(toggle(ratios, ratio))} className="accent-cyan" />
                {ratio}
              </label>
            ))}
          </div>
        </fieldset>
        {texts.length > 0 && (
          <div className="flex flex-col gap-2 md:col-span-2">
            <label className="flex flex-wrap items-center gap-3 font-semibold">
              {t('Replace this text')}
              <select
                value={textId}
                onChange={(event) => setTextId(event.target.value)}
                className="h-10 max-w-full rounded-lg border border-line bg-inset px-3 font-normal pointer-coarse:h-11 pointer-coarse:text-base"
              >
                {texts.map(({ id, value }) => (
                  <option key={id} value={id}>
                    {value.slice(0, 60)}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              rows={3}
              value={lines}
              onChange={(event) => setLines(event.target.value)}
              aria-label={t('New texts, one per line')}
              placeholder={t('New texts, one per line. Leave empty to keep the text.')}
              className="rounded-lg border border-line bg-inset px-3 py-2 placeholder:text-muted pointer-coarse:text-base"
            />
          </div>
        )}
      </div>

      <div className="my-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!chosen.length}
          onClick={() => void render()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-linear-to-r from-[#2f62f0] to-[#8b3df5] px-4 font-semibold text-white transition enabled:hover:brightness-110 disabled:opacity-50 pointer-coarse:h-11"
        >
          <Zap className="size-4 fill-current" aria-hidden />
          {t('Render {n} videos', { n: chosen.length })}
        </button>
        <button type="button" disabled={isChecking || !variations.length} onClick={() => void check()} className={button}>
          {isChecking ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <CopyCheck className="size-4 text-cyan" aria-hidden />}
          {isChecking ? t('Checking {n} of {total}', { n: looks.size + 1, total: variations.length }) : t('Show and compare')}
        </button>
        <p className="text-sm text-muted">{t('Stock sites refuse videos that look too much alike.')}</p>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-amber-300">{trError(error)}</p>}
      {all.length > MAX_VARIATIONS && (
        <p role="alert" className="mb-4 text-sm text-amber-300">
          {t('Those are {n} videos. Only the first {max} are listed.', { n: all.length, max: MAX_VARIATIONS })}
        </p>
      )}
      <ul aria-label={t('Variations')} className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
        {variations.map(({ key, name }, i) => {
          const twin = findTwin(i)
          return (
            <li key={key}>
              <label className="flex h-full cursor-pointer flex-col gap-2 rounded-lg border border-line p-2.5 text-sm has-checked:border-cyan">
                <span className="flex items-start gap-2">
                  <input type="checkbox" checked={!left.includes(key)} onChange={() => setLeft(toggle(left, key))} className="mt-0.5 size-4 shrink-0 accent-cyan" />
                  <span className="min-w-0 break-words">{name}</span>
                </span>
                {looks.has(key) && <img src={looks.get(key)!.url} alt="" className="checkerboard mx-auto max-h-44 max-w-full rounded" />}
                {twin && (
                  <span className={twin.kind === 'same' ? 'text-amber-300' : 'text-muted'}>
                    {twin.kind === 'same'
                      ? t('Almost the same as “{name}”', { name: twin.name })
                      : t('Same picture as “{name}”, in other colors', { name: twin.name })}
                  </span>
                )}
              </label>
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
