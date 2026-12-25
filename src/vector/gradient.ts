// Describes areas whose color changes smoothly: with one color, with a straight gradient, or,
// for soft shadows and glows, with thin steps. Several of them can lie on top of each other, as
// when a shadow falls on a sky. The largest one is found first, then what does not fit it.
import type { Point } from './fitCurve.ts'

export type Rgb = [number, number, number]

export interface Gradient {
  start: Point
  end: Point
  /** Offsets from 0 to 1, in order. */
  stops: { offset: number; color: Rgb }[]
}

/** Neighbors that differ more than this in any channel have an edge between them. */
const EDGE = 12
/** Once the noise is gone, softer edges are tried one after the other. */
const CLEAN_EDGES = [5, 2.5, 1.25]
const MIN_AREA = 300
/** Pixels this close to the expected color fit. The first rounds are less strict. */
const FIT_LIMITS = [28, 16, 10, 7, 6]
/** The part of an area that has to fit. The rest is described separately, more strictly. */
const MIN_FIT = 0.4
const MIN_FIT_REST = 0.6
const SAMPLES = 40_000
/** Steeper changes, per pixel, are shadows, which follow the outline of something. */
const MAX_SLOPE = 2.5
const MIN_COLOR_CHANGE = 10
const MAX_DEPTH = 6
/** Pictures with wider edges than this are very blurred, such as enlarged small ones. */
const MAX_BLUR = 4.5
const MAX_PAINTS = 2000
const BANDS = 32

/** How many pixels a typical strong edge is spread over: 1 when sharp, more when blurred. */
export function measureBlur(rgba: Uint8ClampedArray, width: number, height: number) {
  const widths: number[] = []
  const brightness = (i: number) => (rgba[i] + rgba[i + 1] * 2 + rgba[i + 2]) / 4
  for (let y = 0; y < height; y += 4) {
    let [change, steepest] = [0, 0]
    for (let x = 1; x < width; x++) {
      const i = (y * width + x) * 4
      const step = rgba[i + 3] < 255 || rgba[i - 1] < 255 ? 0 : brightness(i) - brightness(i - 4)
      if (step * change > 0 && Math.abs(step) > 2) {
        change += step
        steepest = Math.max(steepest, Math.abs(step))
        continue
      }
      if (Math.abs(change) > 60) widths.push(Math.abs(change) / steepest)
      change = step
      steepest = Math.abs(step)
    }
  }
  widths.sort((a, b) => a - b)
  return widths.length > 0 ? widths[widths.length >> 1] : 1
}

/** Averages neighbors that are not separated by an edge. Removes JPG noise, keeps outlines. */
export function removeNoise(rgba: Uint8ClampedArray, width: number, height: number) {
  let from = Float32Array.from(rgba)
  let to = from.slice()
  const pass = (step: number) => {
    const isRow = step === 4
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4
        const r = from[i]
        const g = from[i + 1]
        const b = from[i + 2]
        let sumR = r
        let sumG = g
        let sumB = b
        let count = 1
        const position = isRow ? x : y
        const last = isRow ? width - 1 : height - 1
        for (let side = -1; side <= 1; side += 2) {
          if (side < 0 ? position === 0 : position === last) continue
          const j = i + side * step
          const dr = from[j] - r
          const dg = from[j + 1] - g
          const db = from[j + 2] - b
          if (dr >= EDGE || dr <= -EDGE || dg >= EDGE || dg <= -EDGE) continue
          if (db >= EDGE || db <= -EDGE || from[j + 3] < 128) continue
          sumR += from[j]
          sumG += from[j + 1]
          sumB += from[j + 2]
          count++
        }
        to[i] = sumR / count
        to[i + 1] = sumG / count
        to[i + 2] = sumB / count
      }
    }
    ;[from, to] = [to, from]
  }
  for (let round = 0; round < 6; round++) {
    pass(4)
    pass(width * 4)
  }
  return from
}

export function colorAt({ start, end, stops }: Gradient, x: number, y: number): Rgb {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]]
  const t = ((x - start[0]) * dx + (y - start[1]) * dy) / (dx * dx + dy * dy)
  return colorAtOffset(stops, t)
}

export function colorAtOffset(stops: Gradient['stops'], t: number): Rgb {
  if (t <= stops[0].offset) return stops[0].color
  for (let i = 1; i < stops.length; i++) {
    if (t > stops[i].offset) continue
    const [a, b] = [stops[i - 1], stops[i]]
    const part = (t - a.offset) / (b.offset - a.offset)
    return a.color.map((value, c) => value + (b.color[c] - value) * part) as Rgb
  }
  return stops[stops.length - 1].color
}

const largestChange = (a: Rgb, b: Rgb) => Math.max(...a.map((value, c) => Math.abs(value - b[c])))

/** Drops stops that lie on the way between their neighbors. */
function simplifyStops(stops: Gradient['stops']): Gradient['stops'] {
  const ends = [stops[0], stops[stops.length - 1]]
  let worst = 3
  let split = 0
  for (let i = 1; i < stops.length - 1; i++) {
    const error = largestChange(colorAtOffset(ends, stops[i].offset), stops[i].color)
    if (error > worst) [worst, split] = [error, i]
  }
  if (!split) return ends
  const left = simplifyStops(stops.slice(0, split + 1))
  return [...left.slice(0, -1), ...simplifyStops(stops.slice(split))]
}

interface Fit {
  paint: Rgb | Gradient
  fits: Int32Array
  rest: Int32Array
}

/**
 * The color or straight gradient that describes most of these pixels, ignoring those that do not
 * belong to it. Null if there is none.
 */
function fitPaint(
  colors: Float32Array,
  pixels: Int32Array,
  width: number,
  minFit: number,
): Fit | null {
  // A sample is enough to find the colors. Only the last round looks at every pixel.
  const stride = Math.ceil(pixels.length / SAMPLES)
  const sample = pixels.filter((_, i) => i % stride === 0)
  let used = sample
  let best: Fit | null = null
  for (const limit of FIT_LIMITS) {
    const candidates = limit === FIT_LIMITS[FIT_LIMITS.length - 1] ? pixels : sample
    const model = fitModel(colors, used, width)
    const fits = new Int32Array(candidates.length)
    const rest = new Int32Array(candidates.length)
    let [fitting, other] = [0, 0]
    for (const p of candidates) {
      const expected = model.colorOf(p)
      let error = 0
      for (let c = 0; c < 3; c++) {
        error = Math.max(error, Math.abs(expected[c] - colors[p * 4 + c]))
      }
      if (error <= limit) fits[fitting++] = p
      else rest[other++] = p
    }
    if (fitting < candidates.length * minFit) return null
    used = fits.slice(0, fitting)
    best = { paint: model.paint, fits: used, rest: rest.slice(0, other) }
  }
  return best
}

function fitModel(colors: Float32Array, pixels: Int32Array, width: number) {
  const n = pixels.length
  let [mx, my] = [0, 0]
  const mean: Rgb = [0, 0, 0]
  for (const p of pixels) {
    const x = p % width
    mx += x
    my += (p - x) / width
    for (let c = 0; c < 3; c++) mean[c] += colors[p * 4 + c]
  }
  mx /= n
  my /= n
  for (let c = 0; c < 3; c++) mean[c] /= n
  const flat = { paint: mean as Rgb | Gradient, colorOf: (_: number): Rgb => mean }

  // Least squares: how much each channel changes per pixel to the right and down.
  let [xx, xy, yy] = [0, 0, 0]
  const right = [0, 0, 0]
  const down = [0, 0, 0]
  for (const p of pixels) {
    const column = p % width
    const x = column - mx
    const y = (p - column) / width - my
    xx += x * x
    xy += x * y
    yy += y * y
    for (let c = 0; c < 3; c++) {
      const value = colors[p * 4 + c] - mean[c]
      right[c] += x * value
      down[c] += y * value
    }
  }
  const determinant = xx * yy - xy * xy
  if (determinant <= 0) return flat
  let [aa, ab, bb] = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const a = (right[c] * yy - down[c] * xy) / determinant
    const b = (down[c] * xx - right[c] * xy) / determinant
    aa += a * a
    ab += a * b
    bb += b * b
  }
  const angle = Math.atan2(2 * ab, aa - bb) / 2
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)]

  let [low, high] = [Infinity, -Infinity]
  for (const p of pixels) {
    const x = p % width
    const t = x * dx + ((p - x) / width) * dy
    if (t < low) low = t
    if (t > high) high = t
  }
  if (high - low < 8) return flat

  const sums = Array.from({ length: BANDS }, () => [0, 0, 0, 0])
  const offsetOf = (p: number) => {
    const x = p % width
    return (x * dx + ((p - x) / width) * dy - low) / (high - low)
  }
  for (const p of pixels) {
    const sum = sums[Math.min(BANDS - 1, Math.floor(offsetOf(p) * BANDS))]
    for (let c = 0; c < 3; c++) sum[c] += colors[p * 4 + c]
    sum[3]++
  }
  let all: Gradient['stops'] = []
  sums.forEach(([r, g, b, count], i) => {
    // Bands with few pixels say little about the gradient.
    if (count > (n / BANDS) * 0.02) {
      all.push({ offset: (i + 0.5) / BANDS, color: [r / count, g / count, b / count] })
    }
  })
  if (all.length < 4) return flat

  let [change, largest] = [0, 0]
  for (let i = 1; i < all.length; i++) {
    const step = largestChange(all[i - 1].color, all[i].color)
    change += step
    largest = Math.max(largest, step)
  }
  if (change < MIN_COLOR_CHANGE) return flat
  if (change / (high - low) > MAX_SLOPE) return flat
  // Two flat colors with a soft border between them are not a gradient.
  if (largest > Math.max(6, change * 0.35)) return flat

  // The averages are those of the middle of each band, so continue to the very ends.
  const extend = (a: Gradient['stops'][number], b: Gradient['stops'][number], offset: number) => {
    const part = (offset - a.offset) / (b.offset - a.offset)
    const color = a.color.map((value, c) =>
      Math.min(255, Math.max(0, value + (b.color[c] - value) * part)),
    ) as Rgb
    return { offset, color }
  }
  const last = all.length - 1
  if (all[0].offset < 0.05) all = [extend(all[0], all[1], 0), ...all]
  if (all[all.length - 1].offset > 0.95) {
    all = [...all, extend(all[all.length - 1], all[last - 1], 1)]
  }
  const table = Array.from({ length: 257 }, (_, i) => colorAtOffset(all, i / 256))
  const colorOf = (p: number) => table[Math.min(256, Math.max(0, Math.round(offsetOf(p) * 256)))]

  const middle = mx * dx + my * dy
  const point = (t: number): Point => [
    // Pixel centers are half a pixel in.
    mx + (t - middle) * dx + 0.5,
    my + (t - middle) * dy + 0.5,
  ]
  const paint: Rgb | Gradient = { start: point(low), end: point(high), stops: simplifyStops(all) }
  return { paint, colorOf }
}

/** Colors along the main direction in which these pixels differ, in equal steps. */
function makeSteps(
  colors: Float32Array,
  pixels: Int32Array,
  width: number,
  smallestStep: number,
  isMember: (p: number) => boolean,
) {
  const n = pixels.length
  const mean = [0, 0, 0]
  for (const p of pixels) for (let c = 0; c < 3; c++) mean[c] += colors[p * 4 + c] / n
  const covariance = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (const p of pixels) {
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        covariance[a * 3 + b] += (colors[p * 4 + a] - mean[a]) * (colors[p * 4 + b] - mean[b])
      }
    }
  }
  let axis = [0.577, 0.578, 0.576]
  for (let round = 0; round < 12; round++) {
    const next = [0, 1, 2].map((a) =>
      axis.reduce((sum, value, b) => sum + covariance[a * 3 + b] * value, 0),
    )
    const size = Math.hypot(...next)
    if (!size) break
    axis = next.map((value) => value / size)
  }
  const valueOf = (p: number) =>
    colors[p * 4] * axis[0] + colors[p * 4 + 1] * axis[1] + colors[p * 4 + 2] * axis[2]

  const values = Float32Array.from(pixels, valueOf).sort()
  const low = values[Math.floor(n * 0.005)]
  const high = values[Math.floor(n * 0.995)]
  // Steps thinner than a few pixels cannot be traced, so steep changes get fewer of them.
  let [slope, count] = [0, 0]
  for (const p of pixels) {
    if (p % width === width - 1 || !isMember(p + 1) || !isMember(p + width)) continue
    const value = valueOf(p)
    slope += Math.hypot(valueOf(p + 1) - value, valueOf(p + width) - value)
    count++
  }
  const step = Math.max(smallestStep, count ? (slope / count) * 3 : 0)
  const steps = Math.min(40, Math.max(1, Math.round((high - low) / step)))

  const sums = Array.from({ length: steps }, () => [0, 0, 0, 0])
  const stepOf = Uint8Array.from(pixels, (p) =>
    Math.min(steps - 1, Math.max(0, Math.floor(((valueOf(p) - low) / (high - low || 1)) * steps))),
  )
  pixels.forEach((p, i) => {
    const sum = sums[stepOf[i]]
    for (let c = 0; c < 3; c++) sum[c] += colors[p * 4 + c]
    sum[3]++
  })
  return {
    stepOf,
    colors: sums.map(([r, g, b, total]): Rgb => [r / (total || 1), g / (total || 1), b / (total || 1)]),
  }
}

export const rangeOf = ({ stops }: Gradient) =>
  largestChange(stops[0].color, stops[stops.length - 1].color)

export interface SmoothAreas {
  paints: { paint: Rgb | Gradient; group: number }[]
  /** Number in `paints` for every pixel, or -1. */
  paintOf: Int32Array
}

/** `colors` comes from removeNoise(). `smallestStep` is the color difference between two steps. */
export function findSmoothAreas(
  colors: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  smallestStep: number,
  /** From measureBlur(). */
  blur: number,
): SmoothAreas {
  // Areas that are not much wider than a blurred edge are blur. Shadows have to be wider still.
  const areaDepth = Math.max(3, Math.ceil(blur * 0.9))
  const shadowDepth = Math.max(5, Math.ceil(blur * 1.5))
  // Then soft shadows cannot be told from blurred edges, so only clear gradients are used.
  const isBlurred = blur > MAX_BLUR
  const size = width * height
  const paints: SmoothAreas['paints'] = []
  const paintOf = new Int32Array(size).fill(-1)
  // Which pixels take part in the current split. Every split has its own number.
  const member = new Int32Array(size)
  const queue = new Int32Array(size)
  let split = 0

  /** Connected groups of pixels without an edge between them, largest first. */
  function connect(pixels: Int32Array, edge: number) {
    const id = ++split
    for (const p of pixels) member[p] = id
    const groups: Int32Array[] = []
    for (const first of pixels) {
      if (member[first] !== id) continue
      let end = 0
      const visit = (p: number, from: number) => {
        if (member[p] !== id) return
        const [i, j] = [p * 4, from * 4]
        if (Math.abs(colors[i] - colors[j]) > edge) return
        if (Math.abs(colors[i + 1] - colors[j + 1]) > edge) return
        if (Math.abs(colors[i + 2] - colors[j + 2]) > edge) return
        member[p] = 0
        queue[end++] = p
      }
      visit(first, first)
      for (let i = 0; i < end; i++) {
        const p = queue[i]
        const x = p % width
        if (x > 0) visit(p - 1, p)
        if (x < width - 1) visit(p + 1, p)
        if (p >= width) visit(p - width, p)
        if (p < size - width) visit(p + width, p)
      }
      groups.push(queue.slice(0, end))
    }
    return groups.sort((a, b) => b.length - a.length)
  }

  /** The pixels that are more than `depth` pixels away from the edge of the group. */
  function shrink(pixels: Int32Array, depth: number) {
    let id = ++split
    for (const p of pixels) member[p] = id
    let left = pixels
    for (let round = 0; round < depth; round++) {
      const inner = left.filter((p) => {
        const x = p % width
        return (
          x > 0 &&
          x < width - 1 &&
          member[p - 1] === id &&
          member[p + 1] === id &&
          member[p - width] === id &&
          member[p + width] === id
        )
      })
      id = ++split
      for (const p of inner) member[p] = id
      left = inner
    }
    return left
  }

  /** Thin parts are blurred edges, which are not areas of their own. */
  function isThick(pixels: Int32Array, depth: number) {
    return shrink(pixels, depth).length > pixels.length * 0.15
  }

  function addPaint(paint: Rgb | Gradient, group: number, pixels: Iterable<number>) {
    for (const p of pixels) paintOf[p] = paints.length
    paints.push({ paint, group })
  }

  /** Pixels between the areas that were found join the nearest one. */
  function fillGaps(pixels: Int32Array) {
    const id = ++split
    for (const p of pixels) if (paintOf[p] === -1) member[p] = id
    let end = 0
    const spread = (p: number) => {
      const x = p % width
      const visit = (q: number) => {
        if (member[q] !== id) return
        // Clearly another color: a thin line or a small detail on top of the area.
        const { paint } = paints[paintOf[p]]
        const color = Array.isArray(paint) ? paint : colorAt(paint, q % width, Math.floor(q / width))
        for (let c = 0; c < 3; c++) if (Math.abs(color[c] - colors[q * 4 + c]) > 28) return
        member[q] = 0
        paintOf[q] = paintOf[p]
        queue[end++] = q
      }
      if (x > 0) visit(p - 1)
      if (x < width - 1) visit(p + 1)
      if (p >= width) visit(p - width)
      if (p < size - width) visit(p + width)
    }
    for (const p of pixels) if (paintOf[p] !== -1 && member[p] !== id) spread(p)
    for (let i = 0; i < end; i++) spread(queue[i])
  }

  function describe(pixels: Int32Array, edgeLevel: number, depth: number) {
    if (paints.length >= MAX_PAINTS) return
    const fit = fitPaint(colors, pixels, width, isBlurred ? 0.8 : depth ? MIN_FIT_REST : MIN_FIT)
    if (isBlurred) {
      if (!fit || Array.isArray(fit.paint) || rangeOf(fit.paint) < 24) return
      addPaint(fit.paint, paints.length, pixels)
      return
    }
    if (fit && depth < MAX_DEPTH) {
      addPaint(fit.paint, paints.length, fit.fits)
      if (fit.rest.length === 0) return
      for (const part of connect(fit.rest, CLEAN_EDGES[edgeLevel])) {
        if (part.length < MIN_AREA) break // sorted by size
        if (isThick(part, areaDepth)) describe(part, edgeLevel, depth + 1)
      }
      fillGaps(fit.rest)
      return
    }
    // Perhaps two areas were connected by a soft edge.
    for (let level = edgeLevel + 1; level < CLEAN_EDGES.length; level++) {
      const parts = connect(pixels, CLEAN_EDGES[level]).filter((part) => part.length >= MIN_AREA)
      const covered = parts.reduce((sum, part) => sum + part.length, 0)
      if (parts.length < 2 || covered < pixels.length * 0.6) continue
      for (const part of parts) describe(part, level, depth)
      fillGaps(pixels)
      return
    }
    if (!isThick(pixels, shadowDepth)) return
    const id = ++split
    for (const p of pixels) member[p] = id
    const steps = makeSteps(colors, pixels, width, smallestStep, (p) => member[p] === id)
    const firstPaint = paints.length
    for (const color of steps.colors) paints.push({ paint: color, group: firstPaint })
    pixels.forEach((p, i) => (paintOf[p] = firstPaint + steps.stepOf[i]))
  }

  const opaque = Int32Array.from({ length: size }, (_, p) => p).filter((p) => rgba[p * 4 + 3] >= 128)
  for (const area of connect(opaque, CLEAN_EDGES[0])) {
    if (area.length < MIN_AREA) break // sorted by size
    if (isThick(area, areaDepth)) describe(area, 0, 0)
  }
  return { paints, paintOf }
}
