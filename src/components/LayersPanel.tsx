import { ArrowDown, ArrowUp, Combine, FileImage, Split } from 'lucide-react'
import { type ChangeEvent, useMemo, useRef, useState } from 'react'
import { t, tr, trError } from '../lib/i18n'
import { around } from '../scene/groupShapes'
import { openSvg } from '../scene/openSvg'
import { splitLayer } from '../scene/readSvg'
import { joinLayers, LAYER_PRESETS, type Layer, type LayerPreset, readScene, type Scene, spread, writeScene } from '../scene/scene'
import { useStudioStore } from '../store/useStudioStore'

const PRESET_NAMES: Record<LayerPreset, string> = {
  none: 'Still',
  fade: 'Fade in',
  pop: 'Pop',
  bounce: 'Bounce',
  draw: 'Draw on',
  morph: 'Morph',
  parallax: 'Parallax',
}
const SIZES = [1, 0.85, 0.7, 0.5]
const GAPS = [0, 0.1, 0.25, 0.5, 1]

const button =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-40 pointer-coarse:h-11'
const box =
  'h-9 min-w-0 rounded-lg border border-line bg-inset px-2.5 text-sm pointer-coarse:h-11 pointer-coarse:text-base'

export function ImportSvgButton({ onError }: { onError: (message: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  async function open(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so the same file can be chosen again
    if (!file) return
    onError('')
    await openSvg(await file.text(), file.name.replace(/\.[^.]+$/, '')).catch((error: Error) => onError(error.message))
  }
  return (
    <>
      <button type="button" className={button} onClick={() => ref.current?.click()}>
        <FileImage className="size-4 text-cyan" aria-hidden />
        {t('Import SVG')}
      </button>
      <input ref={ref} type="file" accept=".svg,image/svg+xml" aria-label={t('SVG file')} className="hidden" onChange={open} />
    </>
  )
}

function PresetOptions() {
  return LAYER_PRESETS.map((preset) => (
    <option key={preset} value={preset}>
      {tr(PRESET_NAMES[preset])}
    </option>
  ))
}

interface RowProps {
  layer: Layer
  isChosen: boolean
  isFirst: boolean
  isLast: boolean
  onChoose: () => void
  onChange: (patch: Partial<Layer>) => void
  onMove: (step: 1 | -1) => void
}

function LayerRow({ layer, isChosen, isFirst, isLast, onChoose, onChange, onMove }: RowProps) {
  const name = layer.layer
  return (
    <li aria-label={name} className="flex flex-col gap-2 border-b border-line py-3 first:pt-0">
      <div className="flex items-center gap-2">
        <label className="grid size-6 shrink-0 cursor-pointer place-items-center pointer-coarse:size-10">
          <input type="checkbox" checked={isChosen} onChange={onChoose} aria-label={t('Select {name}', { name })} className="size-4 accent-cyan" />
        </label>
        <input
          value={name}
          maxLength={40}
          aria-label={t('Layer name')}
          onChange={(event) => onChange({ layer: event.target.value })}
          className={`${box} flex-1`}
        />
        <button type="button" disabled={isFirst} aria-label={t('Move {name} up', { name })} onClick={() => onMove(1)} className={`${button} px-2.5!`}>
          <ArrowUp className="size-4" aria-hidden />
        </button>
        <button type="button" disabled={isLast} aria-label={t('Move {name} down', { name })} onClick={() => onMove(-1)} className={`${button} px-2.5!`}>
          <ArrowDown className="size-4" aria-hidden />
        </button>
      </div>
      <div className="flex items-center gap-2 pl-8 text-sm text-muted pointer-coarse:pl-0">
        <select
          value={layer.preset}
          aria-label={t('Animation of {name}', { name })}
          onChange={(event) => onChange({ preset: event.target.value as LayerPreset })}
          className={`${box} flex-1 text-ink`}
        >
          <PresetOptions />
        </select>
        {(['start', 'length'] as const).map((key) => (
          <label key={key} className="flex items-center gap-1.5">
            {key === 'start' ? t('Start') : t('Length')}
            <input
              type="number"
              min={key === 'start' ? 0 : 0.1}
              max={300}
              step={0.1}
              value={layer[key]}
              onChange={(event) => {
                const value = event.target.valueAsNumber
                if (value >= (key === 'start' ? 0 : 0.1) && value <= 300) onChange({ [key]: value })
              }}
              className={`${box} w-16 text-ink`}
            />
          </label>
        ))}
      </div>
    </li>
  )
}

export function LayersPanel() {
  const code = useStudioStore((s) => s.code)
  const setCode = useStudioStore((s) => s.setCode)
  const scene = useMemo(() => readScene(code), [code])
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set())
  const [error, setError] = useState('')

  if (!scene) {
    const isSvg = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(code)
    return (
      <div className="flex flex-col items-start gap-4 p-4 text-sm text-muted">
        <p>
          {t('Animate a vector picture layer by layer. Import an SVG, or choose Animate in Image to Vector.')}
        </p>
        <div className="flex flex-wrap gap-2">
          <ImportSvgButton onError={setError} />
          {isSvg && (
            <button
              type="button"
              className={button}
              onClick={() => openSvg(code, useStudioStore.getState().name).catch((e: Error) => setError(e.message))}
            >
              {t('Use the SVG in the code')}
            </button>
          )}
        </div>
        {error && <p role="alert" className="text-amber-300">{trError(error)}</p>}
      </div>
    )
  }

  const { layers } = scene
  const picked = [...chosen].filter((i) => i < layers.length)
  const change = (patch: Partial<Scene>) => setCode(writeScene({ ...scene, ...patch }, code))
  const changeLayer = (index: number, patch: Partial<Layer>) =>
    change({ layers: layers.map((layer, i) => (i === index ? { ...layer, ...patch } : layer)) })

  function move(index: number, step: 1 | -1) {
    const next = [...layers]
    const other = index + step
    ;[next[index], next[other]] = [next[other], next[index]]
    change({ layers: next })
    const follow = (i: number) => (i === index ? other : i === other ? index : i)
    setChosen(new Set([...chosen].map(follow)))
  }
  function join() {
    change({ layers: joinLayers(layers, new Set(picked), around(picked.map((i) => layers[i].box))) })
    setChosen(new Set())
  }
  async function split() {
    const [index] = picked
    const parts = await splitLayer(scene!, layers[index]).catch(() => undefined)
    // The code may have changed while the parts were measured.
    if (useStudioStore.getState().code !== code) return
    if (!parts) return setError(t('This layer has only one part.'))
    setError('')
    change({ layers: layers.flatMap((layer, i) => (i === index ? parts : [layer])) })
    setChosen(new Set())
  }

  const same = layers.every(({ preset }) => preset === layers[0]?.preset) ? layers[0]?.preset : ''
  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="grid grid-cols-2 gap-3 text-sm text-muted">
        <label className="flex flex-col gap-1.5">
          {t('Animation of all layers')}
          <select
            value={same}
            onChange={(event) => {
              const preset = event.target.value as LayerPreset
              change({ layers: layers.map((layer) => ({ ...layer, preset })) })
            }}
            className={`${box} text-ink`}
          >
            {!same && <option value="">{t('Different')}</option>}
            <PresetOptions />
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          {t('One after another')}
          <select
            value=""
            onChange={(event) => change({ layers: spread(layers, Number(event.target.value)) })}
            className={`${box} text-ink`}
          >
            <option value="" disabled>{t('Choose…')}</option>
            {GAPS.map((gap) => (
              <option key={gap} value={gap}>
                {gap ? t('Every {n} seconds', { n: gap }) : t('All at once')}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          {t('Size in the video')}
          <select value={scene.size} onChange={(event) => change({ size: Number(event.target.value) })} className={`${box} text-ink`}>
            {!SIZES.includes(scene.size) && <option>{scene.size}</option>}
            {SIZES.map((size) => (
              <option key={size} value={size}>{Math.round(size * 100)}%</option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-1.5">
          <span>{t('Background')}</span>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label={t('Background color')}
              value={scene.background ?? '#ffffff'}
              onChange={(event) => change({ background: event.target.value })}
              className={`${box} w-14 cursor-pointer p-1!`}
            />
            <button type="button" disabled={!scene.background} onClick={() => change({ background: null })} className={button}>
              {t('None')}
            </button>
          </div>
        </div>
      </div>
      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" checked={scene.leave} onChange={(event) => change({ leave: event.target.checked })} className="size-4 accent-cyan" />
        {t('Leave again at the end, so the video repeats smoothly')}
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-sm font-semibold">{t('Layers')}</h3>
        <button type="button" disabled={picked.length < 2} onClick={join} className={button}>
          <Combine className="size-4" aria-hidden />
          {t('Join')}
        </button>
        <button type="button" disabled={picked.length !== 1} onClick={() => void split()} className={button}>
          <Split className="size-4" aria-hidden />
          {t('Split')}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-amber-300">{trError(error)}</p>}
      {/* What is drawn last lies on top, so it comes first in the list. */}
      <ul aria-label={t('Layers')} className="flex flex-col-reverse">
        {layers.map((layer, i) => (
          <LayerRow
            key={i}
            layer={layer}
            isChosen={chosen.has(i)}
            isFirst={i === layers.length - 1}
            isLast={i === 0}
            onChoose={() => setChosen(new Set(chosen.has(i) ? [...chosen].filter((n) => n !== i) : [...chosen, i]))}
            onChange={(patch) => changeLayer(i, patch)}
            onMove={(step) => move(i, step)}
          />
        ))}
      </ul>
      <div>
        <ImportSvgButton onError={setError} />
      </div>
    </div>
  )
}
