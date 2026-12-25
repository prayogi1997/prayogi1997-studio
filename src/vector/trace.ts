// Turns a flat picture into stacked shapes: large ones at the bottom, details on top.
import { fitOutline, type Outline, type Point } from './fitCurve.ts'
import { CLEAR_CONTRAST, SMALLEST_CLEAR } from './details.ts'
import { type FlatPicture, fromHex, type Paint, TRANSPARENT as CLEAR } from './flatten.ts'
import { colorAt, type Gradient, type Rgb } from './gradient.ts'
import type { Detail } from './options.ts'

export interface Shape {
  paint: Paint
  /** The outside, followed by holes where the picture is transparent. */
  outlines: Outline[]
}

/** `speck`: areas with fewer pixels disappear. `tolerance`: how far a curve may be off, in pixels. */
const DETAILS: Record<Detail, { speck: number; tolerance: number }> = {
  low: { speck: 160, tolerance: 1.8 },
  medium: { speck: 20, tolerance: 0.9 },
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

/**
 * Gives tiny areas the color they touch most, or one much more like their own.
 * Returns false if there were none.
 */
function removeSpecks(
  pixelColors: Int32Array,
  areas: Areas,
  width: number,
  speck: number,
  /** Squared color difference between two labels at a pixel. */
  distance2: (color: number, other: number, p: number) => number,
) {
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
  const replacement = new Map<number, number>()
  for (const [area, counts] of touching) {
    let [best, bestScore, nearest] = [colors[area], -1, Infinity]
    for (const [color, count] of counts) {
      const distance = distance2(colors[area], color, areas.firsts[area])
      const score = count / (400 + distance)
      if (score > bestScore) [best, bestScore] = [color, score]
      nearest = Math.min(nearest, distance)
    }
    if (sizes[area] >= SMALLEST_CLEAR && nearest > CLEAR_CONTRAST ** 2) continue
    replacement.set(area, best)
  }
  if (replacement.size === 0) return false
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
  /** The color that is drawn here, or null when it is transparent. */
  paintAt: (p: number, x: number, y: number) => Rgb | null,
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
  /** Beside a thin line: the place where the color is halfway between the two that are drawn. */
  const findHalf = (x: number, y: number, nx: number, ny: number) => {
    if (Math.min(x - nx, y - ny, x + 2 * nx, y + 2 * ny) < 0) return 0
    if (Math.max(x - nx, x + 2 * nx) >= width || Math.max(y - ny, y + 2 * ny) >= height) return 0
    const p = y * width + x
    const step = ny * width + nx
    const from = paintAt(p, x, y)
    const to = paintAt(p + step, x + nx, y + ny)
    if (!from || !to) return 0
    let size = 0
    for (let c = 0; c < 3; c++) size += (to[c] - from[c]) ** 2
    if (size < 12 ** 2) return 0
    const partAt = (k: number) => {
      let part = 0
      for (let c = 0; c < 3; c++) {
        part += ((original[(p + k * step) * 4 + c] - from[c]) * (to[c] - from[c])) / size
      }
      return part - 0.5
    }
    const [here, next] = [partAt(0), partAt(1)]
    if (here < 0 && next > 0) return -here / (next - here) - 0.5
    if (here >= 0) {
      const before = partAt(-1)
      return before < 0 ? -0.5 - here / (here - before) : 0
    }
    const after = partAt(2)
    return after > 0 ? 0.5 - next / (after - next) : 0
  }
  return (x: number, y: number, nx: number, ny: number) => {
    const farX = [x - nx * (reach - 1), x + nx * reach]
    const farY = [y - ny * (reach - 1), y + ny * reach]
    if (Math.min(...farX, ...farY) < 0) return findHalf(x, y, nx, ny)
    if (Math.max(...farX) >= width || Math.max(...farY) >= height) return findHalf(x, y, nx, ny)
    const p = y * width + x
    const step = ny * width + nx
    const [group, other] = [groupAt(p), groupAt(p + step)]
    if (group === other) return 0
    for (let k = 1; k < reach; k++) {
      // Thin parts have no clean color to compare with.
      if (groupAt(p - k * step) !== group || groupAt(p + step + k * step) !== other) {
        return findHalf(x, y, nx, ny)
      }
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
  const flatColors = paints.map((paint) => (typeof paint === 'string' ? fromHex(paint) : null))
  const colorOf = (label: number, x: number, y: number) =>
    flatColors[label] ?? colorAt(paints[label] as Gradient, x, y)
  const differenceOf = (label: number, other: number, p: number) => {
    // Never a reason to stay: noise in the transparency makes such specks, too.
    if (label === TRANSPARENT || other === TRANSPARENT) return CLEAR_CONTRAST ** 2
    const [x, y] = [p % width, Math.floor(p / width)]
    const [a, b] = [colorOf(label, x, y), colorOf(other, x, y)]
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
  }
  let areas = findAreas(pixelColors, width, height)
  for (let round = 0; round < 4; round++) {
    if (!removeSpecks(pixelColors, areas, width, speck, differenceOf)) break
    areas = findAreas(pixelColors, width, height)
  }
  const { map, colors, firsts } = areas

  const groupAt = (p: number) => (pixelColors[p] === TRANSPARENT ? TRANSPARENT : groupOf[pixelColors[p]])
  const paintAt = (p: number, x: number, y: number) => {
    const label = pixelColors[p]
    if (label === TRANSPARENT) return null
    return colorOf(label, x, y)
  }
  const findEdge = edgeFinder(original, groupAt, paintAt, width, height)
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
  holes.sort((a, b) => enclosed[b] - enclosed[a])
  /** A point in the first pixel of an area. */
  const insideOf = (area: number): Point => [
    (firsts[area] % width) + 0.5,
    Math.floor(firsts[area] / width) + 0.51,
  ]
  /** Whether something drawn earlier, or transparent, lies in the new outline but not in the old one. */
  const coversEarlier = (outline: Point[], old: Point[], rank: number) => {
    let [left, right, top, bottom] = [width, 0, height, 0]
    for (const [x, y] of outline) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    const step = Math.max(1, Math.sqrt(((right - left) * (bottom - top)) / 900))
    let [covered, all] = [0, 0]
    for (let y = top + step / 2; y < bottom; y += step) {
      for (let x = left + step / 2; x < right; x += step) {
        all++
        const p = Math.min(height - 1, Math.floor(y)) * width + Math.min(width - 1, Math.floor(x))
        if (ranks[map[p]] < rank && contains(outline, [x, y]) && !contains(old, [x, y])) covered++
      }
    }
    // A few can lie right on the edge.
    return covered > all * 0.01
  }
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
    // That only matters when something that was drawn earlier would disappear.
    if (
      enclosedSize(outside) > enclosed[area] + added + outside.length &&
      coversEarlier(outside, walks[area], rank)
    ) {
      outside = walks[area]
    }
    const outlines = [fitOutline(outside, tolerance)]
    const cut: number[] = []
    for (const hole of holes) {
      if (enclosed[hole] >= enclosed[area] || !contains(outside, insideOf(hole))) continue
      // What lies inside a hole is open already. Cutting it again would fill it.
      if (cut.some((other) => contains(walks[other], insideOf(hole)))) continue
      cut.push(hole)
      // Turned around, so the hole stays open with every fill rule.
      outlines.push(fitOutline(walks[hole].toReversed(), tolerance))
    }
    return { paint: paints[colors[area]], outlines }
  })
}
