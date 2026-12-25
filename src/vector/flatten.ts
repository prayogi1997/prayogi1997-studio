// Prepares a picture for tracing. Edges of a JPG or PNG are blurred over a few pixels, and a
// tracer turns every blurred step into a sliver. This reduces the picture to a few flat colors
// with hard edges first.
import { type DetailLevel, restoreDetails } from './details.ts'
import { colorAt, findSmoothAreas, type Gradient, measureBlur, rangeOf, removeNoise, type Rgb } from './gradient.ts'
import type { Detail, VectorOptions } from './options.ts'

/** #rrggbb or a gradient. */
export type Paint = string | Gradient

export interface FlatPicture {
  /** For every pixel, its number in `paints` or TRANSPARENT. */
  labels: Uint16Array
  paints: Paint[]
  /** The steps of one soft shadow share a group. Every other label has its own. */
  groupOf: Uint16Array
  /** The original pixels (RGBA), to find the exact position of blurred edges. */
  original: Uint8ClampedArray
  width: number
  height: number
  /** Color along the edge of the picture, or null when that is transparent. */
  background: string | null
}

export const TRANSPARENT = 65535
const LABELS = 65536
/** Color difference between two steps of a soft shadow. */
const SHADE_STEPS: Record<Detail, number> = { low: 14, medium: 8, high: 5 }
/** What is brought back after the picture was made flat. Null: nothing. */
const LOST_DETAILS: Record<Detail, Pick<DetailLevel, 'contrast' | 'smallest'> | null> = {
  low: null,
  medium: { contrast: 20, smallest: 24 },
  high: { contrast: 15, smallest: 12 },
}
const BITS = 5
const BINS = 1 << (3 * BITS)
/** Colors closer than this look the same. 0 to about 441 is the range. */
const MIN_COLOR_DISTANCE = 22
const SIMILAR_COLOR_DISTANCE = 14

const binOf = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
const distance2 = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
const toHex = (color: Rgb) =>
  '#' + color.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')

export const fromHex = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb

function nearest(palette: Rgb[], color: Rgb) {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < palette.length; i++) {
    const distance = distance2(palette[i], color)
    if (distance < bestDistance) [best, bestDistance] = [i, distance]
  }
  return best
}

const isNew = (palette: Rgb[], color: Rgb, distance: number) =>
  palette.every((other) => distance2(other, color) > distance ** 2)

/** The main colors of the picture, most common first. */
function findPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  max: number,
  /** Pixels that already have a gradient. */
  taken: Uint8Array,
  /** How different colors have to be when there is room for more. */
  similar: number,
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

  const mean = (bin: number) =>
    [0, 1, 2].map((c) => sums[bin * 3 + c] / counts[bin]) as Rgb
  const bins = [...counts.keys()].filter((bin) => counts[bin] > 0)
  bins.sort((a, b) => counts[b] - counts[a])

  let palette: Rgb[] = []
  // Noise makes a cloud of bins around every real color, so skip rare ones.
  const rare = Math.max(4, total * 0.00015)
  for (const bin of bins) {
    if (palette.length >= max || (palette.length > 0 && counts[bin] < rare)) break
    const color = mean(bin)
    if (isNew(palette, color, MIN_COLOR_DISTANCE)) palette.push(color)
  }
  addAccents(palette, rgba, taken, max)
  // If there is room left, common colors may be more alike.
  for (const bin of bins) {
    if (palette.length >= max || counts[bin] < total * 0.004) break
    const color = mean(bin)
    if (isNew(palette, color, similar)) palette.push(color)
  }
  // Everything may be described already.
  if (palette.length === 0) return []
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
    isNew(palette.slice(0, i), color, similar),
  )
  return palette.map(toPure)
}

/**
 * Small glowing details, such as an eye, have no flat part. They still need their own color when
 * it is unlike all others and no mixture of two of them.
 */
function addAccents(palette: Rgb[], rgba: Uint8ClampedArray, taken: Uint8Array, max: number) {
  const counts = new Uint32Array(BINS)
  let total = 0
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue
    total++
    if (!taken[i / 4]) counts[binOf(rgba[i], rgba[i + 1], rgba[i + 2])]++
  }
  const bins = [...counts.keys()].filter((bin) => counts[bin] > total * 0.000003)
  bins.sort((a, b) => counts[b] - counts[a])
  for (let round = 0; round < 3 && palette.length < max; round++) {
    const color = bins.map(centerOf).find(
      (color) =>
        isNew(palette, color, 45) &&
        palette.every((a, i) =>
          palette.slice(i + 1).every((b) => mixtureOf(color, a, b)[1] > 30 ** 2),
        ),
    )
    if (!color) return
    // Specks of noise are no accent.
    const count = bins.reduce(
      (sum, bin) => (distance2(centerOf(bin), color) < 30 ** 2 ? sum + counts[bin] : sum),
      0,
    )
    if (count < total * 0.00004) return
    palette.push(color)
  }
}

const middleOf = ({ stops }: Gradient): Rgb =>
  [0, 1, 2].map((c) => (stops[0].color[c] + stops[stops.length - 1].color[c]) / 2) as Rgb

/** Almost white and almost black are meant to be white and black. */
function toPure(color: Rgb): Rgb {
  if (color.every((value) => value > 249)) return [255, 255, 255]
  if (color.every((value) => value < 6)) return [0, 0, 0]
  return color
}

const centerOf = (bin: number) =>
  [bin >> 10, (bin >> 5) & 31, bin & 31].map((value) => value * 8 + 4) as Rgb

function labelPixels(rgba: Uint8ClampedArray, palette: Rgb[]) {
  const table = new Uint16Array(BINS)
  for (let bin = 0; bin < BINS; bin++) {
    table[bin] = nearest(palette, centerOf(bin))
  }
  const labels = new Uint16Array(rgba.length / 4)
  for (let p = 0, i = 0; p < labels.length; p++, i += 4) {
    labels[p] = rgba[i + 3] < 128 ? TRANSPARENT : table[binOf(rgba[i], rgba[i + 1], rgba[i + 2])]
  }
  return labels
}

/** How much of `b` is in the mixture of `a` and `b` nearest to `color`, and its squared distance. */
function mixtureOf(color: Rgb, a: Rgb, b: Rgb): [number, number] {
  const length2 = distance2(a, b) || 1
  let t = 0
  for (let c = 0; c < 3; c++) t += ((color[c] - a[c]) * (b[c] - a[c])) / length2
  t = Math.min(1, Math.max(0, t))
  let error = 0
  for (let c = 0; c < 3; c++) error += (a[c] + (b[c] - a[c]) * t - color[c]) ** 2
  return [t, error]
}

/**
 * Gives every pixel on a blurred edge to one of the two colors that meet there.
 * Thin lines survive, because their color is not a mixture of their surroundings.
 */
function sharpenEdges(
  rgba: Uint8ClampedArray,
  labels: Uint16Array,
  /** Steps of the same shadow belong together. There are no edges between them. */
  groupOf: Uint16Array,
  isShadow: Uint8Array,
  colorOf: (label: number, x: number, y: number) => Rgb,
  width: number,
  height: number,
  /**
   * Only colors that continue for `depth` pixels in all directions count, up to `radius` pixels
   * away. `maxError`: how far a mixture may be from the straight line between two colors.
   */
  { depth, radius, maxError }: { depth: number; radius: number; maxError: number },
) {
  let solid = new Uint8Array(labels.length).fill(1)
  for (let round = 0; round < depth; round++) {
    const inner = new Uint8Array(labels.length)
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x
        if (!solid[p]) continue
        const group = groupOf[labels[p]]
        const isSame = (q: number) => solid[q] === 1 && groupOf[labels[q]] === group
        inner[p] = +(
          isSame(p - 1) &&
          isSame(p + 1) &&
          isSame(p - width) &&
          isSame(p + width) &&
          isSame(p - width - 1) &&
          isSame(p - width + 1) &&
          isSame(p + width - 1) &&
          isSame(p + width + 1)
        )
      }
    }
    solid = inner
  }
  const nearby: [number, number][] = []
  for (let v = -radius; v <= radius; v++) {
    for (let u = -radius; u <= radius; u++) {
      // Every second pixel is enough far away: what is looked for there is large.
      if ((u + v) % 2 === 0 || Math.max(Math.abs(u), Math.abs(v)) < 4) nearby.push([u, v])
    }
  }
  nearby.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2)
  const result = labels.slice()
  const around: number[] = []
  const groups: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x
      if (solid[p] || labels[p] === TRANSPARENT) continue
      if (depth > 1 && isShadow[labels[p]]) continue
      around.length = 0
      groups.length = 0
      for (const [u, v] of nearby) {
        if (x + u < 0 || y + v < 0 || x + u >= width || y + v >= height) continue
        const q = p + v * width + u
        if (!solid[q] || labels[q] === TRANSPARENT) continue
        // Of every group, the nearest color counts.
        const group = groupOf[labels[q]]
        if (groups.includes(group)) continue
        groups.push(group)
        around.push(labels[q])
        if (around.length === 4) break
      }
      // The colors of a shadow change quickly, so only the nearest ones tell where its edge is.
      if (depth > 1 && around.some((label) => isShadow[label])) continue
      const color: Rgb = [rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]]
      const colors = around.map((label) => colorOf(label, x, y))
      let bestLabel = labels[p]
      let best = maxError ** 2
      if (around.length === 1 && distance2(colors[0], color) < 15 ** 2) bestLabel = around[0]
      for (let i = 0; i < around.length; i++) {
        for (let j = i + 1; j < around.length; j++) {
          const [t, error] = mixtureOf(color, colors[i], colors[j])
          if (error < best) {
            best = error
            bestLabel = t < 0.5 ? around[i] : around[j]
          }
        }
      }
      if (groupOf[bestLabel] !== groupOf[labels[p]]) result[p] = bestLabel
    }
  }
  return result
}

/** Smooths jagged outlines: every pixel near one takes the most common label around it. */
function smoothOutlines(
  labels: Uint16Array,
  groupOf: Uint16Array,
  width: number,
  height: number,
  radius: number,
) {
  const circle: [number, number][] = []
  for (let v = -radius; v <= radius; v++) {
    for (let u = -radius; u <= radius; u++) {
      if (u * u + v * v <= radius * radius + 1) circle.push([u, v])
    }
  }
  circle.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2)
  const offsets = circle.map(([u, v]) => v * width + u)
  const result = labels.slice()
  const counts = new Uint8Array(LABELS)
  for (let y = radius; y < height - radius; y++) {
    for (let x = radius; x < width - radius; x++) {
      const p = y * width + x
      const group = groupOf[labels[p]]
      // Far from an outline when the edge of the circle belongs to the same group.
      if (
        groupOf[labels[p - radius]] === group &&
        groupOf[labels[p + radius]] === group &&
        groupOf[labels[p - radius * width]] === group &&
        groupOf[labels[p + radius * width]] === group &&
        groupOf[labels[p - 1]] === group &&
        groupOf[labels[p + 1]] === group &&
        groupOf[labels[p - width]] === group &&
        groupOf[labels[p + width]] === group
      ) {
        continue
      }
      let best = group
      for (const offset of offsets) counts[groupOf[labels[p + offset]]]++
      for (const offset of offsets) {
        const other = groupOf[labels[p + offset]]
        if (counts[other] > counts[best]) best = other
      }
      for (const offset of offsets) counts[groupOf[labels[p + offset]]] = 0
      if (best !== group) {
        // The offsets are sorted by distance.
        result[p] = labels[p + offsets.find((offset) => groupOf[labels[p + offset]] === best)!]
      }
    }
  }
  return result
}

/**
 * Small pieces that look like a neighbor join it. They are leftovers of noise or blur, for
 * example where a gradient does not fit perfectly, and would make its outline rough.
 */
function joinFragments(
  colors: Uint8ClampedArray,
  labels: Uint16Array,
  isShadow: Uint8Array,
  colorOf: (label: number, x: number, y: number) => Rgb,
  width: number,
  height: number,
  blur: number,
) {
  const largest = width * height * 0.0005
  const seen = new Uint8Array(labels.length)
  const queue = new Int32Array(labels.length)
  for (let first = 0; first < labels.length; first++) {
    if (seen[first]) continue
    const own = labels[first]
    const neighbors = new Map<number, number>()
    let end = 0
    const visit = (p: number) => {
      if (labels[p] !== own) neighbors.set(labels[p], (neighbors.get(labels[p]) ?? 0) + 1)
      else if (!seen[p]) {
        seen[p] = 1
        queue[end++] = p
      }
    }
    visit(first)
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      const x = p % width
      if (x > 0) visit(p - 1)
      if (x < width - 1) visit(p + 1)
      if (p >= width) visit(p - width)
      if (p < labels.length - width) visit(p + width)
    }
    if (end > largest || own === TRANSPARENT || isShadow[own]) continue
    const errorOf = (label: number) => {
      let sum = 0
      for (let i = 0; i < end; i++) {
        const p = queue[i]
        const x = p % width
        const color = colorOf(label, x, (p - x) / width)
        let error = 0
        for (let c = 0; c < 3; c++) error += (colors[p * 4 + c] - color[c]) ** 2
        sum += Math.sqrt(error)
      }
      return sum / end
    }
    let best = own
    let bestError = errorOf(own) + 14
    for (const label of neighbors.keys()) {
      if (label === TRANSPARENT || isShadow[label]) continue
      const error = errorOf(label)
      if (error < bestError) {
        best = label
        bestError = error
      }
    }
    if (best !== own) {
      for (let i = 0; i < end; i++) labels[queue[i]] = best
      continue
    }
    // Or it is a piece of the blurred edge between two neighbors.
    if (end > Math.max((blur * 4) ** 2, width * height * 0.00005) || neighbors.size < 2) continue
    const [one, two] = [...neighbors].sort((a, b) => b[1] - a[1]).map(([label]) => label)
    if ([one, two].some((label) => label === TRANSPARENT || isShadow[label])) continue
    let sum = 0
    const nearer: number[] = []
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      const x = p % width
      const y = (p - x) / width
      const color: Rgb = [colors[p * 4], colors[p * 4 + 1], colors[p * 4 + 2]]
      const [t, error] = mixtureOf(color, colorOf(one, x, y), colorOf(two, x, y))
      sum += Math.sqrt(error)
      nearer.push(t < 0.5 ? one : two)
    }
    if (sum / end < errorOf(own) + 14) nearer.forEach((label, i) => (labels[queue[i]] = label))
  }
}

/** Label that covers most of the picture's edge. */
function edgeLabel(labels: Uint16Array, width: number, height: number) {
  const counts = new Uint32Array(LABELS)
  for (let x = 0; x < width; x++) {
    counts[labels[x]]++
    counts[labels[(height - 1) * width + x]]++
  }
  for (let y = 0; y < height; y++) {
    counts[labels[y * width]]++
    counts[labels[y * width + width - 1]]++
  }
  let best = 0
  for (let label = 0; label < LABELS; label++) if (counts[label] > counts[best]) best = label
  return best
}

/** Makes the area that is connected to the edge transparent, or everything in that color. */
function clearBackground(
  labels: Uint16Array,
  background: Set<number>,
  width: number,
  height: number,
  everywhere: boolean,
) {
  if (everywhere) {
    labels.forEach((label, p) => {
      if (background.has(label)) labels[p] = TRANSPARENT
    })
    return
  }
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
  if (hasAlpha) return Uint16Array.from(brightness, (_, p) => (rgba[p * 4 + 3] < 128 ? 0 : 1))
  const threshold = findThreshold(brightness)
  const labels = Uint16Array.from(brightness, (value) => (value <= threshold ? 1 : 0))
  // A light logo on a dark background: the logo is what matters.
  if (edgeLabel(labels, width, height) === 1) return labels.map((label) => 1 - label)
  return labels
}

export function flatten(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: Omit<VectorOptions, 'artboard'>,
): FlatPicture {
  let paints: Paint[]
  let labels: Uint16Array
  let original = rgba
  let finish: (() => void) | undefined
  const blur = Math.min(6, measureBlur(rgba, width, height))
  const groupOf = Uint16Array.from({ length: LABELS }, (_, label) => label)
  if (options.singleColor) {
    paints = ['#ffffff', options.singleColor]
    labels = flattenToSilhouette(rgba, width, height)
  } else {
    const smooth = removeNoise(rgba, width, height)
    const clean = Uint8ClampedArray.from(smooth)
    original = clean
    const taken = new Uint8Array(width * height)
    const smoothPaints: (Rgb | Gradient)[] = []
    const groups: number[] = []
    const indexOfGroup = new Map<number, number>()
    let paintOf: Int32Array | null = null
    if (options.gradients) {
      const areas = findSmoothAreas(smooth, rgba, width, height, SHADE_STEPS[options.detail], blur)
      const areaSizes = new Uint32Array(areas.paints.length)
      for (const area of areas.paintOf) if (area !== -1) areaSizes[area]++
      const isStep = areas.paints.map(
        ({ group }, i) => group !== i || areas.paints[i + 1]?.group === i,
      )
      // Dark shades look alike, so there a slight gradient is not missed.
      const isDark = (color: Rgb) => Math.max(...color) < 100
      const simple = areas.paints.map(({ paint }, i) =>
        Array.isArray(paint) || isStep[i] || rangeOf(paint) >= 16 || !isDark(middleOf(paint))
          ? paint : middleOf(paint),
      )
      // Areas with the same color, such as the letters of a word, share one paint. If every area
      // had its own shade, lines would be cut into pieces where two of them meet.
      const flat: { color: Rgb; index: number }[] = []
      const indexes: number[] = new Array(simple.length)
      const bySize = simple.map((_, i) => i).sort((a, b) => areaSizes[b] - areaSizes[a])
      for (const i of bySize) {
        const paint = simple[i]
        if (isStep[i] || !Array.isArray(paint)) continue
        const limit = isDark(paint) ? 12 : 7
        const same = flat.find(({ color }) => distance2(color, paint) < limit ** 2)
        if (same) indexes[i] = same.index
        else {
          indexes[i] = smoothPaints.length
          flat.push({ color: paint, index: smoothPaints.length })
          smoothPaints.push(toPure(paint))
          groups.push(indexes[i])
        }
      }
      simple.forEach((paint, i) => {
        if (indexes[i] !== undefined) return
        indexes[i] = smoothPaints.length
        const { group } = areas.paints[i]
        if (group === i) indexOfGroup.set(i, smoothPaints.length)
        groups.push(indexOfGroup.get(group)!)
        smoothPaints.push(Array.isArray(paint) ? toPure(paint) : paint)
      })
      paintOf = areas.paintOf.map((paint) => (paint === -1 ? -1 : indexes[paint]))
      const isFlat = simple.map((paint, i) => Array.isArray(paint) && !isStep[i])
      areas.paintOf.forEach((paint, p) => (taken[p] = +(paint !== -1 && !isFlat[paint])))
    }
    // Only common colors are used for small parts. Others belong to the area they were found in.
    const sizes = new Uint32Array(smoothPaints.length)
    paintOf?.forEach((paint) => paint !== -1 && sizes[paint]++)
    const isCommon = (label: number) =>
      label >= smoothPaints.length || sizes[label] > width * height * 0.005
    const known = smoothPaints.filter(
      (paint, label): paint is Rgb => Array.isArray(paint) && isCommon(label),
    )
    // Everything flat counts, or the colors of blurred edges would seem important.
    const similar = options.gradients ? MIN_COLOR_DISTANCE : SIMILAR_COLOR_DISTANCE
    const palette = findPalette(clean, width, height, options.colors, taken, similar).filter((color) =>
      known.every((other) => distance2(other, color) > MIN_COLOR_DISTANCE ** 2),
    )
    if (palette.length + smoothPaints.length === 0) {
      throw new Error('This picture is completely transparent.')
    }
    // Small parts, such as thin letters, take the best color of the whole picture.
    const all = [...smoothPaints, ...palette]
    paints = all.map((paint) => (Array.isArray(paint) ? toHex(paint) : paint))
    const isShadow = new Uint8Array(LABELS)
    groups.forEach((group, label) => {
      groupOf[label] = group
      if (group !== label) isShadow[label] = isShadow[group] = 1
    })
    // The steps of a shadow are no colors of their own: blurred letters would look like them.
    const flatLabels = all.flatMap((paint, label) =>
      Array.isArray(paint) && !isShadow[label] && isCommon(label) ? [label] : [],
    )
    const flatColors = flatLabels.map((label) => all[label] as Rgb)
    labels = new Uint16Array(width * height)
    if (flatColors.length > 0) {
      labels = labelPixels(clean, flatColors).map((label) => flatLabels[label] ?? TRANSPARENT)
    }
    for (let p = 0; p < labels.length; p++) {
      if (rgba[p * 4 + 3] < 128) labels[p] = TRANSPARENT
      else if (paintOf && paintOf[p] !== -1) labels[p] = paintOf[p]
    }
    const colorOf = (label: number, x: number, y: number) => {
      const paint = all[label]
      return Array.isArray(paint) ? paint : colorAt(paint, x, y)
    }
    // First the edges of large areas, which can be very blurred, then those of details.
    for (const reach of [
      { depth: Math.ceil(blur * 0.9), radius: Math.ceil(blur * 2), maxError: 30 },
      { depth: 1, radius: 3, maxError: 45 },
    ]) {
      labels = sharpenEdges(rgba, labels, groupOf, isShadow, colorOf, width, height, reach)
      joinFragments(rgba, labels, isShadow, colorOf, width, height, blur)
    }
    const lost = LOST_DETAILS[options.detail]
    // With few colors, or without gradients, a simple picture is what was asked for.
    if (lost && options.gradients && options.colors >= 16) {
      finish = () => {
        const similar = options.colors > 32 ? 5 : options.colors > 16 ? 7 : 10
        const picture = { colors: clean, labels, paints: all, width, height, transparent: TRANSPARENT }
        restoreDetails(picture, blur, { ...lost, similar })
        paints = all.map((paint) => (Array.isArray(paint) ? toHex(paint) : paint))
      }
    }
  }

  // Blurred pictures need more smoothing. In sharp ones it would round off thin tips.
  const strongest = Math.min(4, Math.max(1, Math.round(Math.max(width, height) / 500)))
  const radius = Math.min(
    strongest,
    { low: 4, medium: Math.round(blur * 0.6) + 1, high: Math.max(1, Math.round(blur * 0.6)) }[options.detail],
  )
  for (let round = 0; round < 2; round++) {
    labels = smoothOutlines(labels, groupOf, width, height, radius)
  }
  finish?.()

  let background = edgeLabel(labels, width, height)
  if (options.removeBackground && background !== TRANSPARENT) {
    // Blurred edges can hold a second, almost equal shade of the background, and holes can have
    // a slight gradient of it.
    const colorsOf = (paint: Paint) =>
      typeof paint === 'string' ? [fromHex(paint)] : paint.stops.map(({ color }) => color)
    const own = colorsOf(paints[background])
    const similar = paints.flatMap((other, label) => {
      if (typeof other !== 'string' && !options.clearHoles) return []
      const isSimilar = colorsOf(other).every((a) => own.some((b) => distance2(a, b) < 40 ** 2))
      return isSimilar ? [label] : []
    })
    clearBackground(labels, new Set([background, ...similar]), width, height, options.clearHoles)
    background = TRANSPARENT
  }

  const paint = paints[background]
  return {
    labels,
    paints,
    groupOf,
    original,
    width,
    height,
    background:
      background === TRANSPARENT
        ? null
        : typeof paint === 'string'
          ? paint
          : // The outside of a round gradient is its end.
            toHex(paint.stops[paint.ratio ? paint.stops.length - 1 : 0].color),
  }
}
