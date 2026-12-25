// Finds areas whose color changes smoothly in one direction, so they can become one shape
// with a gradient instead of many flat bands.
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
/** The same, once the noise is gone. */
const CLEAN_EDGE = 5
const MIN_AREA = 300
const MIN_COLOR_CHANGE = 24
const MAX_GRADIENTS = 100
const BANDS = 32

/** Averages neighbors that are not separated by an edge. Removes JPG noise, keeps outlines. */
export function removeNoise(rgba: Uint8ClampedArray, width: number, height: number) {
  let from = Float32Array.from(rgba)
  let to = from.slice()
  const pass = (step: number, isInside: (p: number) => boolean) => {
    for (let p = 0, i = 0; i < from.length; p++, i += 4) {
      if (!isInside(p)) {
        for (let c = 0; c < 3; c++) to[i + c] = from[i + c]
        continue
      }
      let [r, g, b, count] = [from[i], from[i + 1], from[i + 2], 1]
      for (const j of [i - step, i + step]) {
        if (
          Math.abs(from[j] - from[i]) < EDGE &&
          Math.abs(from[j + 1] - from[i + 1]) < EDGE &&
          Math.abs(from[j + 2] - from[i + 2]) < EDGE &&
          rgba[j + 3] >= 128
        ) {
          r += from[j]
          g += from[j + 1]
          b += from[j + 2]
          count++
        }
      }
      to[i] = r / count
      to[i + 1] = g / count
      to[i + 2] = b / count
    }
    ;[from, to] = [to, from]
  }
  for (let round = 0; round < 6; round++) {
    pass(4, (p) => p % width > 0 && p % width < width - 1)
    pass(width * 4, (p) => p >= width && p < width * (height - 1))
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

/** The straight gradient that describes these pixels, or null if none comes close. */
function fitGradient(colors: Float32Array, pixels: Int32Array, width: number): Gradient | null {
  const n = pixels.length
  let [mx, my] = [0, 0]
  const mean = [0, 0, 0]
  for (const p of pixels) {
    mx += p % width
    my += Math.floor(p / width)
    for (let c = 0; c < 3; c++) mean[c] += colors[p * 4 + c]
  }
  mx /= n
  my /= n
  for (let c = 0; c < 3; c++) mean[c] /= n

  // Least squares: how much each channel changes per pixel to the right and down.
  let [xx, xy, yy] = [0, 0, 0]
  const right = [0, 0, 0]
  const down = [0, 0, 0]
  for (const p of pixels) {
    const x = (p % width) - mx
    const y = Math.floor(p / width) - my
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
  if (determinant <= 0) return null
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
    const t = (p % width) * dx + Math.floor(p / width) * dy
    low = Math.min(low, t)
    high = Math.max(high, t)
  }
  if (high - low < 8) return null

  const sums = Array.from({ length: BANDS }, () => [0, 0, 0, 0])
  const offsetOf = (p: number) =>
    ((p % width) * dx + Math.floor(p / width) * dy - low) / (high - low)
  for (const p of pixels) {
    const sum = sums[Math.min(BANDS - 1, Math.floor(offsetOf(p) * BANDS))]
    for (let c = 0; c < 3; c++) sum[c] += colors[p * 4 + c]
    sum[3]++
  }
  const all: Gradient['stops'] = []
  sums.forEach(([r, g, b, count], i) => {
    if (count > 0) all.push({ offset: (i + 0.5) / BANDS, color: [r / count, g / count, b / count] })
  })
  if (all.length < 4) return null

  // Two flat colors with a soft border between them are not a gradient.
  let [change, largest] = [0, 0]
  for (let i = 1; i < all.length; i++) {
    const step = largestChange(all[i - 1].color, all[i].color)
    change += step
    largest = Math.max(largest, step)
  }
  if (change < MIN_COLOR_CHANGE || largest > change * 0.35) return null

  let error = 0
  for (const p of pixels) {
    const expected = colorAtOffset(all, offsetOf(p))
    for (let c = 0; c < 3; c++) error += (expected[c] - colors[p * 4 + c]) ** 2
  }
  if (Math.sqrt(error / n / 3) > 8) return null

  const point = (t: number): Point => {
    const middle = mx * dx + my * dy
    // Pixel centers are half a pixel in.
    return [mx + (t - middle) * dx + 0.5, my + (t - middle) * dy + 0.5]
  }
  return { start: point(low), end: point(high), stops: simplifyStops(all) }
}

/**
 * Calls `onFound` for every smooth area that is a gradient. `colors` comes from removeNoise().
 */
export function findGradients(
  colors: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  onFound: (gradient: Gradient, pixels: Int32Array) => void,
) {
  const seen = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  const areas: Int32Array[] = []
  for (let first = 0; first < seen.length; first++) {
    if (seen[first] || rgba[first * 4 + 3] < 128) continue
    let end = 0
    const visit = (p: number, from: number) => {
      if (seen[p] || rgba[p * 4 + 3] < 128) return
      for (let c = 0; c < 3; c++) {
        if (Math.abs(colors[p * 4 + c] - colors[from * 4 + c]) > CLEAN_EDGE) return
      }
      seen[p] = 1
      queue[end++] = p
    }
    visit(first, first)
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      const x = p % width
      if (x > 0) visit(p - 1, p)
      if (x < width - 1) visit(p + 1, p)
      if (p >= width) visit(p - width, p)
      if (p < seen.length - width) visit(p + width, p)
    }
    if (end >= MIN_AREA) areas.push(queue.slice(0, end))
  }
  areas.sort((a, b) => b.length - a.length)
  let found = 0
  for (const pixels of areas) {
    if (found === MAX_GRADIENTS) break
    const gradient = fitGradient(colors, pixels, width)
    if (!gradient) continue
    found++
    onFound(gradient, pixels)
  }
}
