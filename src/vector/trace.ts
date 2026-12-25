// Turns a flat picture into stacked shapes: large ones at the bottom, details on top.
import { fitOutline, type Outline, type Point } from './fitCurve.ts'
import { type FlatPicture, type Paint, TRANSPARENT as CLEAR } from './flatten.ts'
import type { Detail } from './options.ts'

export interface Shape {
  paint: Paint
  /** The outside, followed by holes where the picture is transparent. */
  outlines: Outline[]
}

/** `speck`: areas with fewer pixels disappear. `tolerance`: how far a curve may be off, in pixels. */
const DETAILS: Record<Detail, { speck: number; tolerance: number }> = {
  low: { speck: 160, tolerance: 1.8 },
  medium: { speck: 40, tolerance: 0.9 },
  high: { speck: 10, tolerance: 0.6 },
}
/** Every shape continues this many pixels under the shapes on top of it, so no gaps show. */
const OVERLAP = 3
const TRANSPARENT = -1

interface Areas {
  /** Number of the area that each pixel belongs to. */
  map: Int32Array
  colors: number[]
  sizes: number[]
  /** First pixel of each area, in reading order. */
  firsts: number[]
}

/** Groups connected pixels of the same color. */
function findAreas(pixelColors: Int32Array, width: number, height: number): Areas {
  const map = new Int32Array(pixelColors.length).fill(-1)
  const [colors, sizes, firsts]: number[][] = [[], [], []]
  const queue = new Int32Array(pixelColors.length)
  for (let first = 0; first < map.length; first++) {
    if (map[first] !== -1) continue
    const area = colors.length
    const color = pixelColors[first]
    let end = 0
    const visit = (p: number) => {
      if (map[p] !== -1 || pixelColors[p] !== color) return
      map[p] = area
      queue[end++] = p
    }
    visit(first)
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      const x = p % width
      if (x > 0) visit(p - 1)
      if (x < width - 1) visit(p + 1)
      if (p >= width) visit(p - width)
      if (p < width * (height - 1)) visit(p + width)
    }
    colors.push(color)
    sizes.push(end)
    firsts.push(first)
  }
  return { map, colors, sizes, firsts }
}

/** Gives tiny areas the color they touch most. Returns false if there were none. */
function removeSpecks(pixelColors: Int32Array, areas: Areas, width: number, speck: number) {
  const { map, sizes, colors } = areas
  const touching = new Map<number, Map<number, number>>()
  const touch = (p: number, q: number) => {
    const area = map[p]
    if (sizes[area] >= speck || map[q] === area) return
    const counts = touching.get(area) ?? new Map<number, number>()
    // Joining a real shape is better than joining another speck.
    const weight = sizes[map[q]] >= speck ? 1000 : 1
    counts.set(colors[map[q]], (counts.get(colors[map[q]]) ?? 0) + weight)
    touching.set(area, counts)
  }
  for (let p = 0; p < map.length; p++) {
    if (p % width < width - 1) {
      touch(p, p + 1)
      touch(p + 1, p)
    }
    if (p < map.length - width) {
      touch(p, p + width)
      touch(p + width, p)
    }
  }
  if (touching.size === 0) return false
  const replacement = new Map<number, number>()
  for (const [area, counts] of touching) {
    replacement.set(area, [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0])
  }
  for (let p = 0; p < map.length; p++) {
    const color = replacement.get(map[p])
    if (color !== undefined) pixelColors[p] = color
  }
  return true
}

/**
 * Walks around the outside of a group of pixels, clockwise, starting at its first pixel in
 * reading order. Gives the middle of every pixel side it passes.
 */
function walkOutline(
  first: number,
  width: number,
  isInside: (x: number, y: number) => boolean,
  /** How far the real edge lies outside of this pixel side. (nx, ny) points outside. */
  offsetOf: (x: number, y: number, nx: number, ny: number) => number,
) {
  const startX = first % width
  const startY = (first - startX) / width
  const points: Point[] = []
  // Position on the pixel grid and direction. The group is always on the right-hand side.
  let [x, y, dx, dy] = [startX, startY, 1, 0]
  do {
    const offset = offsetOf(x + (dx - dy - 1) / 2, y + (dx + dy - 1) / 2, dy, -dx)
    points.push([x + dx / 2 + dy * offset, y + dy / 2 - dx * offset])
    x += dx
    y += dy
    // The two pixels ahead, left and right of the walking direction.
    const left = isInside(x + (dx + dy - 1) / 2, y + (dy - dx - 1) / 2)
    const right = isInside(x + (dx - dy - 1) / 2, y + (dy + dx - 1) / 2)
    if (!right) [dx, dy] = [-dy, dx]
    else if (left) [dx, dy] = [dy, -dx]
  } while (x !== startX || y !== startY || dx !== 1 || dy !== 0)
  return points
}

/**
 * A blurred edge is spread over a few pixels. How much of each color they hold tells where the
 * edge really is, much more precisely than whole pixels can.
 */
function edgeFinder(
  original: Uint8ClampedArray,
  /** Steps of one shadow have the same group. */
  groupAt: (p: number) => number,
  width: number,
  height: number,
) {
  const reach = 4
  const inside = [0, 0, 0, 0]
  const change = [0, 0, 0, 0]
  const read = (p: number, c: number) => {
    const alpha = original[p * 4 + 3]
    return c === 3 ? alpha : (original[p * 4 + c] * alpha) / 255
  }
  return (x: number, y: number, nx: number, ny: number) => {
    const farX = [x - nx * (reach - 1), x + nx * reach]
    const farY = [y - ny * (reach - 1), y + ny * reach]
    if (Math.min(...farX, ...farY) < 0) return 0
    if (Math.max(...farX) >= width || Math.max(...farY) >= height) return 0
    const p = y * width + x
    const step = ny * width + nx
    const [group, other] = [groupAt(p), groupAt(p + step)]
    if (group === other) return 0
    for (let k = 1; k < reach; k++) {
      // Thin parts have no clean color to compare with.
      if (groupAt(p - k * step) !== group || groupAt(p + step + k * step) !== other) return 0
    }
    let size = 0
    for (let c = 0; c < 4; c++) {
      inside[c] = read(p - (reach - 1) * step, c)
      change[c] = read(p + reach * step, c) - inside[c]
      size += change[c] ** 2
    }
    if (size < 15 ** 2) return 0
    let offset = 0
    for (let k = 1 - reach; k <= reach; k++) {
      let outsidePart = 0
      for (let c = 0; c < 4; c++) {
        outsidePart += ((read(p + k * step, c) - inside[c]) * change[c]) / size
      }
      outsidePart = Math.min(1, Math.max(0, outsidePart))
      offset += k <= 0 ? -outsidePart : 1 - outsidePart
    }
    return Math.min(2, Math.max(-2, offset))
  }
}

function enclosedSize(points: Point[]) {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[(i + 1) % points.length]
    sum += ax * by - bx * ay
  }
  return Math.abs(sum / 2)
}

function contains(outline: Point[], [x, y]: Point) {
  let inside = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i]
    const [bx, by] = outline[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

export function trace(
  { labels, paints, groupOf, original, width, height }: FlatPicture,
  detail: Detail,
): Shape[] {
  const { speck, tolerance: largest } = DETAILS[detail]
  // The same deviation is more visible in a small picture, because it is enlarged more.
  const tolerance = largest * Math.min(1, Math.max(0.45, Math.max(width, height) / 2048))
  const pixelColors = Int32Array.from(labels, (label) => (label === CLEAR ? TRANSPARENT : label))
  let areas = findAreas(pixelColors, width, height)
  for (let round = 0; round < 4; round++) {
    if (!removeSpecks(pixelColors, areas, width, speck)) break
    areas = findAreas(pixelColors, width, height)
  }
  const { map, colors, firsts } = areas

  const groupAt = (p: number) => (pixelColors[p] === TRANSPARENT ? TRANSPARENT : groupOf[pixelColors[p]])
  const findEdge = edgeFinder(original, groupAt, width, height)
  const walks = firsts.map((first, area) =>
    walkOutline(
      first,
      width,
      (x, y) => x >= 0 && y >= 0 && x < width && y < height && map[y * width + x] === area,
      findEdge,
    ),
  )
  const enclosed = walks.map(enclosedSize)
  // Everything inside a shape encloses less than the shape itself, so it ends up on top.
  const order = colors.map((_, area) => area).filter((area) => colors[area] !== TRANSPARENT)
  order.sort((a, b) => enclosed[b] - enclosed[a])
  const ranks = new Int32Array(colors.length).fill(-1)
  order.forEach((area, rank) => (ranks[area] = rank))

  const pixelsOf: number[][] = order.map(() => [])
  for (let p = 0; p < map.length; p++) {
    const rank = ranks[map[p]]
    if (rank < 0) continue
    const x = p % width
    // Only pixels beside something drawn later can grow.
    if (
      (x > 0 && ranks[map[p - 1]] > rank) ||
      (x < width - 1 && ranks[map[p + 1]] > rank) ||
      (p >= width && ranks[map[p - width]] > rank) ||
      (p < map.length - width && ranks[map[p + width]] > rank)
    ) {
      pixelsOf[rank].push(p)
    }
  }

  const holes = colors.map((_, area) => area).filter((area) => colors[area] === TRANSPARENT)
  const grown = new Int32Array(map.length).fill(-1)

  return order.map((area, rank) => {
    let first = firsts[area]
    let ring = pixelsOf[rank]
    let added = 0
    for (let step = 0; step < OVERLAP; step++) {
      const next: number[] = []
      const visit = (p: number) => {
        if (grown[p] === rank || ranks[map[p]] <= rank) return
        grown[p] = rank
        first = Math.min(first, p)
        added++
        next.push(p)
      }
      for (const p of ring) {
        const x = p % width
        if (x > 0) visit(p - 1)
        if (x < width - 1) visit(p + 1)
        if (p >= width) visit(p - width)
        if (p < map.length - width) visit(p + width)
      }
      ring = next
    }
    const isInside = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false
      const p = y * width + x
      return map[p] === area || grown[p] === rank
    }
    let outside = walkOutline(first, width, isInside, (x, y, nx, ny) =>
      // Where the shape continues under another one, nobody sees its edge.
      map[y * width + x] === area ? findEdge(x, y, nx, ny) : 0,
    )
    // A ring with a small gap closes when it grows, and would then cover everything inside it.
    if (enclosedSize(outside) > enclosed[area] + added + outside.length) outside = walks[area]
    const outlines = [fitOutline(outside, tolerance)]
    for (const hole of holes) {
      const start: Point = [(firsts[hole] % width) + 0.5, Math.floor(firsts[hole] / width) + 0.51]
      if (enclosed[hole] < enclosed[area] && contains(outside, start)) {
        // Turned around, so the hole stays open with every fill rule.
        outlines.push(fitOutline(walks[hole].toReversed(), tolerance))
      }
    }
    return { paint: paints[colors[area]], outlines }
  })
}
