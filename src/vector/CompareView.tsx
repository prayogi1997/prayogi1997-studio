import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react'
import { pathData } from './shapes'
import { chooseShapes, type Picture, useVectorStore } from './useVectorStore'
import { t } from '../lib/i18n'

interface CompareViewProps {
  picture: Picture
  zoom: number
  showOutline: boolean
  /** Compare with the vector before it was edited, instead of the original. */
  showBefore: boolean
}

/** Finds and shows shapes by their place on the artboard. */
function useShapes({ result, edits }: Picture, isEditing: boolean) {
  const parts = isEditing ? result?.parts : undefined
  const paths = useMemo(() => parts?.map(pathData), [parts])
  const areas = useMemo(() => paths?.map((path) => new Path2D(path)), [paths])
  if (!result || !paths || !areas) return
  const { width, height } = result.picture
  const scale = Math.min(result.width / width, result.height / height)
  const left = (result.width - width * scale) / 2
  const top = (result.height - height * scale) / 2
  return {
    transform: `translate(${left} ${top}) scale(${scale})`,
    paths,
    /** The topmost shape there. `x` and `y` are parts of the artboard. */
    find(x: number, y: number) {
      const context = document.createElement('canvas').getContext('2d')!
      const [px, py] = [(x * result.width - left) / scale, (y * result.height - top) / scale]
      const removed = new Set(edits.removed)
      return areas.findLastIndex((area, i) => !removed.has(i) && context.isPointInPath(area, px, py))
    },
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const tag = 'pointer-events-none absolute top-3 rounded-md bg-desk/85 px-2.5 py-1 text-sm font-semibold'

/** The vector on the left of the divider and the original on the right. */
export function CompareView({ picture, zoom, showOutline, showBefore }: CompareViewProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [divider, setDivider] = useState(50) // percent
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 }) // part of the picture in the middle
  const pressed = useRef<{ x: number; y: number } | null>(null)
  const drag = useRef<{ x: number; y: number; center: typeof center } | null>(null)
  const { result, traced, outline, original, before } = picture
  const { isEditing, chosen } = useVectorStore()
  const shapes = useShapes(picture, isEditing)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setBox({ width, height })
    })
    observer.observe(boxRef.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => setCenter({ x: 0.5, y: 0.5 }), [picture.id, zoom])

  const ratio = result ? result.width / result.height : 1
  const fitWidth = Math.min(box.width - 32, (box.height - 32) * ratio)
  const width = Math.max(0, fitWidth * zoom)
  const height = width / ratio
  const place = {
    width,
    height,
    left: box.width / 2 - width * center.x,
    top: box.height / 2 - height * center.y,
  }

  function choose(event: PointerEvent) {
    if (!isEditing || !shapes) return
    const frame = boxRef.current!.getBoundingClientRect()
    const [x, y] = [event.clientX - frame.left, event.clientY - frame.top]
    const found = shapes.find((x - place.left) / width, (y - place.top) / height)
    if (found === -1) return chooseShapes([])
    if (chosen.includes(found)) return chooseShapes(chosen.filter((i) => i !== found))
    // On a touch screen there is no Shift key, so every tap adds.
    chooseShapes(event.shiftKey || event.pointerType !== 'mouse' ? [...chosen, found] : [found])
  }

  function moveDivider(event: PointerEvent) {
    const { left, width } = boxRef.current!.getBoundingClientRect()
    setDivider(clamp(((event.clientX - left) / width) * 100, 0, 100))
  }
  function handleKey(event: KeyboardEvent) {
    const step = { ArrowLeft: -2, ArrowRight: 2, Home: -100, End: 100 }[event.key]
    if (!step) return
    event.preventDefault()
    setDivider((value) => clamp(value + step, 0, 100))
  }

  return (
    <div
      ref={boxRef}
      data-testid="compare"
      className={`relative size-full overflow-hidden bg-[repeating-conic-gradient(#1a2336_0_25%,#131b2b_0_50%)] bg-size-[24px_24px] select-none ${zoom > 1 ? 'cursor-grab touch-none active:cursor-grabbing' : 'touch-pan-y'} ${isEditing && zoom === 1 ? 'cursor-pointer' : ''}`}
      onPointerDown={(event) => {
        pressed.current = { x: event.clientX, y: event.clientY }
        if (zoom === 1) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, y: event.clientY, center }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        const { x, y, center: from } = drag.current
        setCenter({
          x: clamp(from.x - (event.clientX - x) / width, 0, 1),
          y: clamp(from.y - (event.clientY - y) / height, 0, 1),
        })
      }}
      onPointerUp={(event) => {
        const from = pressed.current
        if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5) choose(event)
        drag.current = pressed.current = null
      }}
      onPointerCancel={() => (drag.current = pressed.current = null)}
    >
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - divider}% 0 0)` }}>
        {traced && (
          <img
            src={showOutline ? outline : traced}
            alt={t('Vector result')}
            draggable={false}
            className="absolute max-w-none"
            style={place}
          />
        )}
      </div>
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${divider}%)` }}>
        <img
          src={showBefore && before ? before : original}
          alt={showBefore ? t('Before editing') : t('Original')}
          draggable={false}
          className="absolute max-w-none object-contain"
          style={place}
        />
      </div>
      {isEditing && result && shapes && chosen.length > 0 && (
        <svg
          data-testid="chosen"
          viewBox={`0 0 ${result.width} ${result.height}`}
          className="pointer-events-none absolute max-w-none fill-cyan/35 stroke-cyan"
          style={place}
        >
          <g transform={shapes.transform}>
            {chosen.map((i) => (
              <path key={i} d={shapes.paths[i]} strokeWidth="2" vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        </svg>
      )}
      <span className={`${tag} left-3`}>{t('Vector')}</span>
      <span className={`${tag} right-3`}>{showBefore ? t('Before editing') : t('Original')}</span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('Compare the vector with the original')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(divider)}
        onKeyDown={handleKey}
        onPointerUp={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          event.stopPropagation()
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          event.stopPropagation()
          moveDivider(event)
        }}
        className="absolute inset-y-0 w-8 -translate-x-1/2 cursor-ew-resize touch-none pointer-coarse:w-14"
        style={{ left: `${divider}%` }}
      >
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-playhead" />
        <span className="absolute top-1/2 left-1/2 h-12 w-4 -translate-1/2 rounded-md bg-playhead" />
      </div>
    </div>
  )
}
