// Changes to a traced picture: other colors, and shapes that are left out. The traced shapes stay as
// they are, so every change can be undone.
import { matchColors } from '../lib/brand.ts'
import { getLightness, withLightness } from '../lib/colors.ts'
import { fromHex, type Paint } from './flatten.ts'
import type { Rgb } from './gradient.ts'
import { areaOf } from './shapes.ts'
import type { Shape } from './trace.ts'

export interface Edits {
  /** New color for each paint: a traced color, or "gradient 1" and so on. */
  colors: Record<string, string>
  /** Gradients that stay gradients, in the shades of another color. */
  tints: Record<string, string>
  /** Numbers of shapes. */
  removed: number[]
}

export const NO_EDITS: Edits = { colors: {}, tints: {}, removed: [] }
export const isEdited = ({ colors, tints, removed }: Edits) =>
  removed.length > 0 || Object.keys(colors).length > 0 || Object.keys(tints).length > 0

const toHex = (color: Rgb) =>
  `#${color.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`

/** Names the paint of every shape. */
export function readKeys(shapes: Shape[]) {
  const gradients = new Map<Paint, string>()
  return shapes.map(({ paint }) => {
    if (typeof paint === 'string') return paint
    if (!gradients.has(paint)) gradients.set(paint, `gradient ${gradients.size + 1}`)
    return gradients.get(paint)!
  })
}

function paintOf(paint: Paint, key: string, { colors, tints }: Edits): Paint {
  if (colors[key]) return colors[key]
  if (typeof paint === 'string' || !tints[key]) return paint
  const stops = paint.stops.map((stop) => ({
    ...stop,
    color: fromHex(withLightness(tints[key], getLightness(toHex(stop.color)))),
  }))
  return { ...paint, stops }
}

export function applyEdits(shapes: Shape[], edits: Edits): Shape[] {
  if (!isEdited(edits)) return shapes
  const removed = new Set(edits.removed)
  const keys = readKeys(shapes)
  // Shapes with the same gradient keep sharing it.
  const paints = new Map<string, Paint>()
  return shapes.flatMap((shape, i) => {
    if (removed.has(i)) return []
    const key = keys[i]
    if (!paints.has(key)) paints.set(key, paintOf(shape.paint, key, edits))
    return [{ ...shape, paint: paints.get(key)! }]
  })
}

export interface Swatch {
  id: string
  paint: Paint
  /** All paints that look like this now. */
  keys: string[]
  /** Numbers of the shapes. */
  shapes: number[]
  area: number
}

/** The colors that are left, the one that covers the most first. */
export function readPalette(shapes: Shape[], edits: Edits): Swatch[] {
  const removed = new Set(edits.removed)
  const swatches = new Map<string, Swatch>()
  readKeys(shapes).forEach((key, i) => {
    if (removed.has(i)) return
    const paint = paintOf(shapes[i].paint, key, edits)
    const id = typeof paint === 'string' ? paint.toLowerCase() : key
    let swatch = swatches.get(id)
    if (!swatch) swatches.set(id, (swatch = { id, paint, keys: [], shapes: [], area: 0 }))
    if (!swatch.keys.includes(key)) swatch.keys.push(key)
    swatch.shapes.push(i)
    swatch.area += areaOf(shapes[i])
  })
  return [...swatches.values()].sort((a, b) => b.area - a.area)
}

export function recolor(edits: Edits, swatches: Swatch[], color: string): Edits {
  const colors = { ...edits.colors }
  for (const key of swatches.flatMap(({ keys }) => keys)) colors[key] = color
  return { ...edits, colors }
}

/** Gives all of them the color that covers the most. */
export function joinColors(edits: Edits, swatches: Swatch[]) {
  const flat = swatches.filter(({ paint }) => typeof paint === 'string')
  const main = flat.reduce((a, b) => (b.area > a.area ? b : a), flat[0])
  return main ? recolor(edits, swatches, main.paint as string) : edits
}

export const removeShapes = (edits: Edits, shapes: Iterable<number>): Edits => ({
  ...edits,
  removed: [...new Set([...edits.removed, ...shapes])],
})

/** Changes all colors to those of a palette. Black, white and grays stay. */
export function applyPalette(shapes: Shape[], edits: Edits, palette: string[]): Edits {
  const swatches = readPalette(shapes, edits)
  const main = ({ paint }: Swatch) =>
    typeof paint === 'string' ? paint : toHex(paint.stops[Math.floor(paint.stops.length / 2)].color)
  const matches = matchColors(swatches.map(main), palette)
  let next = edits
  for (const swatch of swatches) {
    const color = matches.get(main(swatch))
    if (!color) continue
    if (typeof swatch.paint === 'string') next = recolor(next, [swatch], color)
    else next = { ...next, tints: { ...next.tints, ...Object.fromEntries(swatch.keys.map((key) => [key, color])) } }
  }
  return next
}
