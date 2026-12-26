// Fills a square tile with drawings. Whatever sticks out on one side comes back on the other, so
// the tile can be repeated without a visible seam.
import { exportVector } from './exportVector.ts'
import type { Point } from './fitCurve.ts'
import { moveShape } from './shapes.ts'
import type { Drawing } from './splitSheet.ts'
import type { Shape } from './trace.ts'

export const LAYOUTS = ['grid', 'brick', 'scattered'] as const

export interface PatternOptions {
  layout: (typeof LAYOUTS)[number]
  /** How many drawings stand beside each other. */
  columns: number
  /** Part of its place that a drawing fills, from 0 to 1. */
  size: number
  /** Turn every drawing by another angle. */
  turn: boolean
  /** #rrggbb, or null for none. */
  background: string | null
  /** Another number gives another arrangement. */
  seed: number
}

export const DEFAULT_PATTERN: PatternOptions = {
  ...{ layout: 'brick', columns: 4, size: 0.7, turn: false, background: '#ffffff', seed: 1 },
}

const TILE = 4000

/** Random numbers that are the same every time. */
function makeRandom(seed: number) {
  let state = seed * 0x9e3779b9
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Distance in a repeated tile, so also across its edges. */
const apart = (a: Point, b: Point) =>
  Math.hypot(...a.map((value, axis) => Math.min(Math.abs(value - b[axis]), 1 - Math.abs(value - b[axis]))))

/** Chooses a drawing for every place, with equal ones far from each other. */
function spreadDrawings(places: Point[], count: number) {
  const used: Point[][] = Array.from({ length: count }, () => [])
  return places.map((place) => {
    const fewest = Math.min(...used.map((list) => list.length))
    const scores = used.map((list) =>
      list.length > fewest + 1 ? -1 : Math.min(1, ...list.map((other) => apart(place, other))),
    )
    const best = scores.indexOf(Math.max(...scores))
    used[best].push(place)
    return best
  })
}

/** Middle points, in parts of the tile. */
function findPlaces({ layout, columns, seed }: PatternOptions): Point[] {
  // Every second row is moved, so an odd number of rows would not fit when it repeats.
  const rows = layout === 'brick' ? columns + (columns % 2) : columns
  if (layout !== 'scattered') {
    return Array.from({ length: rows * columns }, (_, i): Point => {
      const row = Math.floor(i / columns)
      const shift = layout === 'brick' && row % 2 ? 1 : 0.5
      return [(((i % columns) + shift) / columns) % 1, (row + 0.5) / rows]
    })
  }
  const random = makeRandom(seed)
  const places: Point[] = []
  while (places.length < columns * columns) {
    let [best, farthest]: [Point, number] = [[random(), random()], -1]
    for (let i = 0; i < 40 + places.length * 4; i++) {
      const place: Point = [random(), random()]
      const nearest = Math.min(2, ...places.map((other) => apart(place, other)))
      if (nearest > farthest) [best, farthest] = [place, nearest]
    }
    places.push(best)
  }
  return places
}

export function makePattern(drawings: Drawing[], options: PatternOptions) {
  const { layout, columns, size, turn, background, seed } = options
  const random = makeRandom(seed + 1000)
  const side = (TILE / columns) * size * (layout === 'scattered' ? 0.8 : 1)
  const shapes: Shape[] = []
  if (background) {
    const corners: Point[] = [[TILE, 0], [TILE, TILE], [0, TILE]]
    shapes.push({ paint: background, outlines: [{ start: [0, 0], segments: corners.map((point) => [point]) }] as Shape['outlines'] })
  }
  const places = findPlaces(options)
  const spread = spreadDrawings(places, drawings.length)
  places.forEach(([px, py], i) => {
    // In rows, the next row starts with another drawing. Otherwise equal ones form columns.
    const row = Math.floor(i / columns)
    const number = layout === 'scattered' ? spread[i] : i + (columns % drawings.length === 0 ? row : 0)
    const { shapes: parts, box } = drawings[number % drawings.length]
    const angle = turn ? (random() - 0.5) * (layout === 'scattered' ? 2 : 0.5) * Math.PI : 0
    // A turned drawing needs the room of its diagonal.
    const reach = turn ? Math.hypot(box[2], box[3]) : Math.max(box[2], box[3])
    const scale = side / reach
    const [cos, sin] = [Math.cos(angle) * scale, Math.sin(angle) * scale]
    const [middleX, middleY] = [box[0] + box[2] / 2, box[1] + box[3] / 2]
    const half = side / 2
    for (const dx of [-1, 0, 1]) {
      for (const dy of [-1, 0, 1]) {
        const [x, y] = [(px + dx) * TILE, (py + dy) * TILE]
        if (x < -half || y < -half || x > TILE + half || y > TILE + half) continue
        for (const part of parts) {
          shapes.push(
            moveShape(part, ([u, v]) => {
              const [a, b] = [u - middleX, v - middleY]
              return [x + a * cos - b * sin, y + a * sin + b * cos]
            }),
          )
        }
      }
    }
  })
  return exportVector(shapes, { width: TILE, height: TILE, background: null }, 'square', true)
}
