// Prepares a picture for tracing. Edges of a JPG or PNG are blurred over a few pixels, and a
// tracer turns every blurred step into a sliver. This reduces the picture to a few flat colors
// with hard edges first.
import { colorAt, findGradients, type Gradient, removeNoise, type Rgb } from './gradient.ts'
import type { VectorOptions } from './options.ts'

/** #rrggbb or a gradient. */
export type Paint = string | Gradient

export interface FlatPicture {
  /** For every pixel, its number in `paints` or TRANSPARENT. */
  labels: Uint8Array
  paints: Paint[]
  /** The original pixels (RGBA), to find the exact position of blurred edges. */
  original: Uint8ClampedArray
  width: number
  height: number
  /** Color along the edge of the picture, or null when that is transparent. */
  background: string | null
}

export const TRANSPARENT = 255
const BITS = 5
const BINS = 1 << (3 * BITS)
/** Colors closer than this look the same. 0 to about 441 is the range. */
const MIN_COLOR_DISTANCE = 22

const binOf = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
const distance2 = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
const toHex = (color: Rgb) =>
  '#' + color.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')

const fromHex = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb

function nearest(palette: Rgb[], color: Rgb) {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < palette.length; i++) {
    const distance = distance2(palette[i], color)
    if (distance < bestDistance) [best, bestDistance] = [i, distance]
  }
  return best
}

/** The main colors of the picture, most common first. */
function findPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  max: number,
  /** Pixels that already have a gradient. */
  taken: Uint8Array,
) {
  const counts = new Float64Array(BINS)
  const sums = new Float64Array(BINS * 3)
  let total = 0
  const add = (i: number) => {
    const bin = binOf(rgba[i], rgba[i + 1], rgba[i + 2])
    counts[bin]++
    for (let c = 0; c < 3; c++) sums[bin * 3 + c] += rgba[i + c]
    total++
  }
  const differs = (i: number, j: number) =>
    Math.abs(rgba[i] - rgba[j]) +
      Math.abs(rgba[i + 1] - rgba[j + 1]) +
      Math.abs(rgba[i + 2] - rgba[j + 2]) >
    30
  // Colors on blurred edges are mixtures, so only flat areas count.
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = (y * width + x) * 4
      if (rgba[i + 3] < 128 || taken[i / 4]) continue
      if (differs(i, i + 8) || differs(i, i - 8)) continue
      if (differs(i, i + width * 8) || differs(i, i - width * 8)) continue
      add(i)
    }
  }
  if (total < width * height * 0.02 && !taken.includes(1)) {
    // Almost nothing is flat, as in a photo. Use everything.
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] >= 128) add(i)
  }

  const bins = [...counts.keys()].filter((bin) => counts[bin] > 0)
  bins.sort((a, b) => counts[b] - counts[a])
  const mean = (bin: number) =>
    [0, 1, 2].map((c) => sums[bin * 3 + c] / counts[bin]) as Rgb

  let palette: Rgb[] = []
  // Noise makes a cloud of bins around every real color, so skip rare ones.
  const rare = Math.max(4, total * 0.00015)
  for (const bin of bins) {
    if (palette.length >= max || (palette.length > 0 && counts[bin] < rare)) break
    const color = mean(bin)
    if (palette.every((other) => distance2(other, color) > MIN_COLOR_DISTANCE ** 2)) {
      palette.push(color)
    }
  }
  // k-means: move every color to the middle of the pixels it stands for.
  for (let round = 0; round < 4; round++) {
    const totals = palette.map(() => [0, 0, 0, 0])
    for (const bin of bins) {
      const sum = totals[nearest(palette, mean(bin))]
      for (let c = 0; c < 3; c++) sum[c] += sums[bin * 3 + c]
      sum[3] += counts[bin]
    }
    palette = palette.map((color, i) => {
      const [r, g, b, count] = totals[i]
      return count ? [r / count, g / count, b / count] : color
    })
  }
  // Noise pulls the middle away from the real color, so finish near the most common shade.
  const groups = palette.map((): number[] => [])
  for (const bin of bins) groups[nearest(palette, mean(bin))].push(bin)
  palette = palette.map((color, i) => {
    if (groups[i].length === 0) return color
    const mode = mean(groups[i][0]) // bins are sorted, so this is the most common one
    const close = groups[i].filter((bin) => distance2(mean(bin), mode) < 10 ** 2)
    const count = close.reduce((sum, bin) => sum + counts[bin], 0)
    return [0, 1, 2].map(
      (c) => close.reduce((sum, bin) => sum + sums[bin * 3 + c], 0) / count,
    ) as Rgb
  })
  // k-means may have moved two colors together. The first is the most common one.
  palette = palette.filter((color, i) =>
    palette.slice(0, i).every((other) => distance2(other, color) > MIN_COLOR_DISTANCE ** 2),
  )
  // Almost white and almost black are meant to be white and black.
  return palette.map((color): Rgb => {
    if (color.every((value) => value > 249)) return [255, 255, 255]
    if (color.every((value) => value < 6)) return [0, 0, 0]
    return color
  })
}

function labelPixels(rgba: Uint8ClampedArray, palette: Rgb[]) {
  const table = new Uint8Array(BINS)
  for (let bin = 0; bin < BINS; bin++) {
    const color: Rgb = [bin >> 10, (bin >> 5) & 31, bin & 31].map((v) => v * 8 + 4) as Rgb
    table[bin] = nearest(palette, color)
  }
  const labels = new Uint8Array(rgba.length / 4)
  for (let p = 0, i = 0; p < labels.length; p++, i += 4) {
    labels[p] = rgba[i + 3] < 128 ? TRANSPARENT : table[binOf(rgba[i], rgba[i + 1], rgba[i + 2])]
  }
  return labels
}

/**
 * Gives every pixel on a blurred edge to one of the two colors that meet there.
 * Thin lines survive, because their color is not a mixture of their surroundings.
 */
function sharpenEdges(
  rgba: Uint8ClampedArray,
  labels: Uint8Array,
  colorOf: (label: number, x: number, y: number) => Rgb,
  width: number,
  height: number,
) {
  const radius = 3
  const solid = new Uint8Array(labels.length)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x
      const label = labels[p]
      solid[p] = +(
        labels[p - 1] === label &&
        labels[p + 1] === label &&
        labels[p - width] === label &&
        labels[p + width] === label &&
        labels[p - width - 1] === label &&
        labels[p - width + 1] === label &&
        labels[p + width - 1] === label &&
        labels[p + width + 1] === label
      )
    }
  }
  const result = labels.slice()
  const around: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      if (solid[p] || labels[p] === TRANSPARENT) continue
      around.length = 0
      for (let v = Math.max(0, y - radius); v <= Math.min(height - 1, y + radius); v++) {
        for (let u = Math.max(0, x - radius); u <= Math.min(width - 1, x + radius); u++) {
          const q = v * width + u
          if (solid[q] && labels[q] !== TRANSPARENT && !around.includes(labels[q])) around.push(labels[q])
        }
      }
      if (around.length < 2) continue
      const color: Rgb = [rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]]
      let best = 45 ** 2 // how far a mixture may be from the straight line between two colors
      for (let i = 0; i < around.length; i++) {
        for (let j = i + 1; j < around.length; j++) {
          const a = colorOf(around[i], x, y)
          const b = colorOf(around[j], x, y)
          const length2 = distance2(a, b) || 1
          let t = 0
          for (let c = 0; c < 3; c++) t += ((color[c] - a[c]) * (b[c] - a[c])) / length2
          t = Math.min(1, Math.max(0, t))
          const mixed = a.map((value, c) => value + (b[c] - value) * t) as Rgb
          const error = distance2(mixed, color)
          if (error < best) {
            best = error
            result[p] = t < 0.5 ? around[i] : around[j]
          }
        }
      }
    }
  }
  return result
}

/** Smooths jagged outlines: every pixel near one takes the most common label around it. */
function smoothOutlines(labels: Uint8Array, width: number, height: number, radius: number) {
  const offsets: number[] = []
  for (let v = -radius; v <= radius; v++) {
    for (let u = -radius; u <= radius; u++) {
      if (u * u + v * v <= radius * radius + 1) offsets.push(v * width + u)
    }
  }
  const result = labels.slice()
  const counts = new Uint8Array(256)
  for (let y = radius; y < height - radius; y++) {
    for (let x = radius; x < width - radius; x++) {
      const p = y * width + x
      const label = labels[p]
      // Far from an outline when the edge of the circle has the same color.
      if (
        labels[p - radius] === label &&
        labels[p + radius] === label &&
        labels[p - radius * width] === label &&
        labels[p + radius * width] === label &&
        labels[p - 1] === label &&
        labels[p + 1] === label &&
        labels[p - width] === label &&
        labels[p + width] === label
      ) {
        continue
      }
      let best = label
      for (const offset of offsets) counts[labels[p + offset]]++
      for (const offset of offsets) {
        const other = labels[p + offset]
        if (counts[other] > counts[best]) best = other
      }
      for (const offset of offsets) counts[labels[p + offset]] = 0
      result[p] = best
    }
  }
  return result
}

/** Label that covers most of the picture's edge. */
function edgeLabel(labels: Uint8Array, width: number, height: number) {
  const counts = new Uint32Array(256)
  for (let x = 0; x < width; x++) {
    counts[labels[x]]++
    counts[labels[(height - 1) * width + x]]++
  }
  for (let y = 0; y < height; y++) {
    counts[labels[y * width]]++
    counts[labels[y * width + width - 1]]++
  }
  return counts.indexOf(Math.max(...counts))
}

/** Makes the area that is connected to the edge transparent. The same color inside stays. */
function clearBackground(labels: Uint8Array, background: Set<number>, width: number, height: number) {
  const queue: number[] = []
  const visit = (p: number) => {
    if (!background.has(labels[p])) return
    labels[p] = TRANSPARENT
    queue.push(p)
  }
  for (let x = 0; x < width; x++) {
    visit(x)
    visit((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    visit(y * width)
    visit(y * width + width - 1)
  }
  while (queue.length > 0) {
    const p = queue.pop()!
    const x = p % width
    if (x > 0) visit(p - 1)
    if (x < width - 1) visit(p + 1)
    if (p >= width) visit(p - width)
    if (p < labels.length - width) visit(p + width)
  }
}

/** Otsu's method: the brightness that best separates light from dark. */
function findThreshold(brightness: Uint8Array) {
  const counts = new Float64Array(256)
  for (const value of brightness) counts[value]++
  const sum = counts.reduce((total, count, value) => total + count * value, 0)
  let [below, sumBelow, best, first, last] = [0, 0, -1, 128, 128]
  for (let value = 0; value < 255; value++) {
    below += counts[value]
    sumBelow += counts[value] * value
    const above = brightness.length - below
    if (!below || !above) continue
    const spread = below * above * (sumBelow / below - (sum - sumBelow) / above) ** 2
    if (spread > best) [best, first, last] = [spread, value, value]
    else if (spread === best) last = value
  }
  return (first + last) / 2 // the middle of an empty gap, so blurred edges split evenly
}

function flattenToSilhouette(rgba: Uint8ClampedArray, width: number, height: number) {
  const brightness = new Uint8Array(width * height)
  let hasAlpha = false
  for (let p = 0, i = 0; p < brightness.length; p++, i += 4) {
    const alpha = rgba[i + 3] / 255
    if (alpha < 0.5) hasAlpha = true
    const value = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
    brightness[p] = value * alpha + 255 * (1 - alpha)
  }
  // With a transparent background, the object itself is the silhouette.
  if (hasAlpha) return brightness.map((_, p) => (rgba[p * 4 + 3] < 128 ? 0 : 1))
  const threshold = findThreshold(brightness)
  const labels = brightness.map((value) => (value <= threshold ? 1 : 0))
  // A light logo on a dark background: the logo is what matters.
  if (edgeLabel(labels, width, height) === 1) return labels.map((label) => 1 - label)
  return labels
}

export function flatten(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: Pick<VectorOptions, 'colors' | 'gradients' | 'removeBackground' | 'singleColor'>,
): FlatPicture {
  let paints: Paint[]
  let labels: Uint8Array
  let original = rgba
  if (options.singleColor) {
    paints = ['#ffffff', options.singleColor]
    labels = flattenToSilhouette(rgba, width, height)
  } else {
    const smooth = removeNoise(rgba, width, height)
    const clean = Uint8ClampedArray.from(smooth)
    original = clean
    const gradients: Gradient[] = []
    const gradientOf = new Uint8Array(width * height) // counted from 1
    const taken = new Uint8Array(width * height)
    if (options.gradients) {
      findGradients(smooth, rgba, width, height, (gradient, pixels) => {
        gradients.push(gradient)
        for (const p of pixels) {
          gradientOf[p] = gradients.length
          taken[p] = 1
        }
      })
    }
    const palette = findPalette(clean, width, height, options.colors, taken)
    if (palette.length + gradients.length === 0) {
      throw new Error('This picture is completely transparent.')
    }
    paints = [...palette.map(toHex), ...gradients]
    labels = palette.length > 0 ? labelPixels(clean, palette) : new Uint8Array(width * height)
    for (let p = 0; p < labels.length; p++) {
      if (rgba[p * 4 + 3] < 128) labels[p] = TRANSPARENT
      else if (gradientOf[p]) labels[p] = palette.length + gradientOf[p] - 1
    }
    const colorOf = (label: number, x: number, y: number) =>
      palette[label] ?? colorAt(gradients[label - palette.length], x, y)
    labels = sharpenEdges(rgba, labels, colorOf, width, height)
  }

  const radius = Math.min(4, Math.max(1, Math.round(Math.max(width, height) / 500)))
  for (let round = 0; round < 2; round++) labels = smoothOutlines(labels, width, height, radius)

  let background = edgeLabel(labels, width, height)
  if (options.removeBackground && background !== TRANSPARENT) {
    // Blurred edges can hold a second, almost equal shade of the background.
    const color = paints[background]
    const similar = paints.flatMap((other, label) =>
      typeof color === 'string' &&
      typeof other === 'string' &&
      distance2(fromHex(color), fromHex(other)) < 40 ** 2
        ? [label]
        : [],
    )
    clearBackground(labels, new Set([background, ...similar]), width, height)
    background = TRANSPARENT
  }

  const paint = paints[background]
  return {
    labels,
    paints,
    original,
    width,
    height,
    background:
      background === TRANSPARENT
        ? null
        : typeof paint === 'string'
          ? paint
          : toHex(paint.stops[0].color),
  }
}
