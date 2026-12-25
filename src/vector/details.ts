// Compares the flat picture with the original and brings back what got lost: thin lines, small
// spots, and the exact color of small parts.
import { colorAt, type Gradient, type Rgb } from './gradient.ts'

/** Wider than this is no thin line, so its color can be measured in its middle. */
const PEAK_REACH = 3
/** Colors in one detail may differ this much. A line that slowly changes becomes a few parts. */
const SPREAD = 26
const COLOR_WEIGHT = 0.12
/** Parts with fewer pixels are looked for again. */
const FRAGMENT = 60
/** Smaller parts stay when they are this different, such as the dot of an i. */
export const CLEAR_CONTRAST = 90
export const SMALLEST_CLEAR = 8

export interface DetailLevel {
  /** The smallest color difference that counts, from 0 to 255. */
  contrast: number
  /** Smaller details, in pixels, are left out. */
  smallest: number
  /** Details whose colors differ less than this share one. */
  similar: number
}

interface Picture {
  colors: Uint8ClampedArray
  labels: Uint16Array
  /** Colors of details are added at the end. */
  paints: (Rgb | Gradient)[]
  width: number
  height: number
  transparent: number
}

const distance2 = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

/** Nobody sees the difference between two colors that are almost black. */
const isBlack = (r: number, g: number, b: number) => Math.max(r, g, b) < 40

/** Finds an almost equal color among the details, or adds a new one. */
function makeColorFinder(paints: Picture['paints'], similar: number, most: number) {
  const first = paints.length
  return (color: Rgb) => {
    let [best, bestDistance] = [-1, similar ** 2]
    for (let label = first; label < paints.length; label++) {
      const distance = distance2(paints[label] as Rgb, color)
      if (distance < bestDistance) [best, bestDistance] = [label, distance]
    }
    if (best !== -1 || paints.length >= most) return best
    paints.push(color)
    return paints.length - 1
  }
}

type FindColor = ReturnType<typeof makeColorFinder>

/** Small parts took the nearest common color, which can be quite wrong. They get their own. */
function correctColors({ colors, labels, paints, width, transparent }: Picture, findColor: FindColor) {
  const size = labels.length
  const seen = new Uint8Array(size)
  const queue = new Int32Array(size)
  const result = labels.slice()
  for (let first = 0; first < size; first++) {
    if (seen[first]) continue
    seen[first] = 1
    const own = labels[first]
    let end = 0
    queue[end++] = first
    const neighbors = new Map<number, number>()
    const visit = (p: number) => {
      if (labels[p] !== own) neighbors.set(labels[p], (neighbors.get(labels[p]) ?? 0) + 1)
      if (seen[p] || labels[p] !== own) return
      seen[p] = 1
      queue[end++] = p
    }
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      const x = p % width
      if (x > 0) visit(p - 1)
      if (x < width - 1) visit(p + 1)
      if (p >= width) visit(p - width)
      if (p < size - width) visit(p + width)
    }
    const paint = paints[own]
    if (own === transparent || !Array.isArray(paint) || end > size * 0.02) continue
    // The pixels at the edge are mixed with what lies beside them.
    const isInner = (p: number, reach: number) =>
      [reach, -reach, reach * width, -reach * width].every((step) => labels[p + step] === own)
    let count = 0
    const sum = [0, 0, 0]
    for (const reach of [2, 1]) {
      for (let i = 0; i < end; i++) {
        const p = queue[i]
        if (!isInner(p, reach)) continue
        for (let c = 0; c < 3; c++) sum[c] += colors[p * 4 + c]
        count++
      }
      if (count >= Math.max(4, end * 0.05)) break
      sum.fill(0)
      count = 0
    }
    if (!count || end < FRAGMENT) {
      // Pieces of a thin line. Without them, addDetails() finds the whole line.
      const [label] = [...neighbors].reduce((a, b) => (b[1] > a[1] ? b : a), [own, 0])
      if (label !== transparent) for (let i = 0; i < end; i++) result[queue[i]] = label
      continue
    }
    const color = sum.map((value) => value / count) as Rgb
    if (distance2(color, paint) < 9 ** 2 || (isBlack(...color) && isBlack(...paint))) continue
    const label = findColor(color)
    if (label === -1) continue
    for (let i = 0; i < end; i++) result[queue[i]] = label
  }
  labels.set(result)
}

/** Finds groups of pixels that clearly differ from the flat picture. Returns how many there were. */
function addDetails(
  { colors, labels, paints, width, height, transparent }: Picture,
  findColor: FindColor,
  blur: number,
  { contrast, smallest }: DetailLevel,
) {
  const size = labels.length
  const paintAt = (label: number, p: number): Rgb => {
    const paint = paints[label]
    return Array.isArray(paint) ? paint : colorAt(paint, p % width, Math.floor(p / width))
  }
  const near = Math.min(5, Math.ceil(blur) + 1)
  const around: number[] = []
  for (let v = -near; v <= near; v++) {
    for (let u = -near; u <= near; u++) if (u * u + v * v <= near * near) around.push(v * width + u)
  }
  /** The softened edge between two areas is a mixture of both, and no detail. */
  const isMixture = (p: number, own: Rgb) => {
    const label = labels[p]
    const tried: number[] = [label]
    const [r, g, b] = [colors[p * 4], colors[p * 4 + 1], colors[p * 4 + 2]]
    for (const step of around) {
      const other = labels[p + step]
      if (tried.includes(other)) continue
      tried.push(other)
      if (other === transparent) return true
      const [or, og, ob] = paintAt(other, p)
      const [dr, dg, db] = [or - own[0], og - own[1], ob - own[2]]
      const length2 = dr * dr + dg * dg + db * db
      if (!length2) continue
      const t = ((r - own[0]) * dr + (g - own[1]) * dg + (b - own[2]) * db) / length2
      const part = Math.min(1, Math.max(0, t))
      const er = own[0] + dr * part - r
      const eg = own[1] + dg * part - g
      const eb = own[2] + db * part - b
      // A JPG stores brightness more exactly than color, which shows most at strong edges.
      const edge = Math.sqrt(length2)
      const isBright = Math.abs(0.3 * er + 0.59 * eg + 0.11 * eb) < contrast * 0.9 + edge * 0.06
      if (isBright && er * er + eg * eg + eb * eb < (contrast * 0.9 + edge * 0.2) ** 2) return true
    }
    return false
  }

  // How much every pixel differs from its paint, and in which direction.
  const strength = new Float32Array(size)
  const change = new Int16Array(size * 3)
  for (let y = near; y < height - near; y++) {
    for (let x = near; x < width - near; x++) {
      const p = y * width + x
      if (labels[p] === transparent) continue
      const own = paintAt(labels[p], p)
      let sum = 0
      for (let c = 0; c < 3; c++) {
        const difference = colors[p * 4 + c] - own[c]
        change[p * 3 + c] = difference
        sum += difference * difference
      }
      // JPG noise is mostly a change of color. Lines and spots are also brighter or darker.
      const [r, g, b] = [change[p * 3], change[p * 3 + 1], change[p * 3 + 2]]
      const brightness = 3 * (0.3 * r + 0.59 * g + 0.11 * b) ** 2
      sum = brightness + Math.max(0, sum - brightness) * COLOR_WEIGHT
      if (sum < (contrast * 0.4) ** 2 || isMixture(p, own)) continue
      if (isBlack(...own) && isBlack(colors[p * 4], colors[p * 4 + 1], colors[p * 4 + 2])) continue
      strength[p] = Math.sqrt(sum)
    }
  }

  // Across a soft line, the strongest place shows its color, and half of that is its edge.
  const peak = new Int32Array(size).fill(-1)
  for (let y = PEAK_REACH; y < height - PEAK_REACH; y++) {
    for (let x = PEAK_REACH; x < width - PEAK_REACH; x++) {
      const p = y * width + x
      if (!strength[p]) continue
      let best = p
      for (let v = -PEAK_REACH; v <= PEAK_REACH; v++) {
        for (let u = -PEAK_REACH; u <= PEAK_REACH; u++) {
          const q = p + v * width + u
          if (strength[q] <= strength[best]) continue
          const together =
            change[p * 3] * change[q * 3] +
            change[p * 3 + 1] * change[q * 3 + 1] +
            change[p * 3 + 2] * change[q * 3 + 2]
          const lengths = Math.hypot(change[p * 3], change[p * 3 + 1], change[p * 3 + 2]) *
            Math.hypot(change[q * 3], change[q * 3 + 1], change[q * 3 + 2])
          if (together > lengths * 0.8) best = q
        }
      }
      if (strength[best] >= contrast && strength[p] >= strength[best] * 0.5) peak[p] = best
    }
  }

  const queue = new Int32Array(size)
  const reach = near + 1
  const beside = [reach, -reach].flatMap((far) => [far, far * width, far * width + far, far * width - far])
  /** Where a line gets thinner, it looks paler. It still is the line that it touches. */
  const continued = (color: Rgb, end: number) => {
    if (end >= FRAGMENT) return null
    const under = paintAt(labels[queue[0]], queue[0])
    const tried = new Set<number>()
    // Right beside the line, pixels look like its soft edge, so there is a small gap.
    for (let i = 0; i < end; i++) {
      for (const step of beside) {
        const label = labels[queue[i] + step]
        if (tried.has(label)) continue
        tried.add(label)
        const paint = paints[label]
        if (label === transparent || !Array.isArray(paint)) continue
        const length2 = distance2(under, paint)
        if (length2 < contrast ** 2) continue
        let part = 0
        for (let c = 0; c < 3; c++) part += ((color[c] - under[c]) * (paint[c] - under[c])) / length2
        if (part < 0.75 || part > 1.05) continue
        const mixture = under.map((value, c) => value + (paint[c] - value) * part) as Rgb
        if (distance2(mixture, color) < 10 ** 2) return label
      }
    }
    return null
  }
  let found = 0
  for (let first = 0; first < size; first++) {
    if (peak[first] === -1) continue
    const sum = [0, 0, 0]
    let end = 0
    const visit = (p: number) => {
      const q = peak[p] * 4
      if (q < 0) return
      if (end > 0) {
        const count = Math.max(1, end)
        for (let c = 0; c < 3; c++) if (Math.abs(sum[c] / count - colors[q + c]) > SPREAD) return
      }
      for (let c = 0; c < 3; c++) sum[c] += colors[q + c]
      peak[p] = -1
      queue[end++] = p
    }
    visit(first)
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      for (const step of [1, -1, width, -width, width + 1, width - 1, 1 - width, -1 - width]) {
        visit(p + step)
      }
    }
    const color = sum.map((value) => value / end) as Rgb
    if (end < smallest) {
      const under = paintAt(labels[queue[0]], queue[0])
      if (end < SMALLEST_CLEAR || distance2(under, color) < CLEAR_CONTRAST ** 2) continue
      // A dot, not the thin end of a line.
      const xs = Array.from({ length: end }, (_, i) => queue[i] % width)
      const ys = Array.from({ length: end }, (_, i) => Math.floor(queue[i] / width))
      const wide = Math.max(...xs) - Math.min(...xs) + 1
      const tall = Math.max(...ys) - Math.min(...ys) + 1
      if (Math.max(wide, tall) > Math.min(wide, tall) * 2) continue
    }
    const label = continued(color, end) ?? findColor(color)
    if (label === -1) continue
    for (let i = 0; i < end; i++) labels[queue[i]] = label
    found++
  }
  return found
}

/**
 * Every pixel takes the color beside it that is most like its own, but rather the one that most
 * of its neighbors have. This joins lines that were cut into pieces, and removes slivers.
 */
function settle({ colors, labels, paints, width, height, transparent }: Picture, contrast: number) {
  const size = labels.length
  const penalty = contrast ** 2 * 0.12
  const steps = [1, -1, width, -width, width + 1, width - 1, 1 - width, -1 - width]
  const costOf = (label: number, p: number) => {
    const paint = paints[label]
    const [r, g, b] = Array.isArray(paint) ? paint : colorAt(paint, p % width, Math.floor(p / width))
    const i = p * 4
    let others = 0
    for (const step of steps) if (labels[p + step] !== label) others++
    return (colors[i] - r) ** 2 + (colors[i + 1] - g) ** 2 + (colors[i + 2] - b) ** 2 + others * penalty
  }
  // Only what changed, and what lies beside it, is looked at again.
  let active = new Uint8Array(size).fill(1)
  for (let round = 0; round < 6; round++) {
    const next = new Uint8Array(size)
    let changed = 0
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x
        const own = labels[p]
        if (!active[p] || own === transparent) continue
        let best = own
        let bestCost = -1
        for (let k = 0; k < 8; k++) {
          const other = labels[p + steps[k]]
          if (other === own || other === best || other === transparent) continue
          if (bestCost < 0) bestCost = costOf(own, p)
          const cost = costOf(other, p)
          if (cost < bestCost) [best, bestCost] = [other, cost]
        }
        if (best === own) continue
        labels[p] = best
        changed++
        next[p] = 1
        for (const step of steps) next[p + step] = 1
      }
    }
    active = next
    if (changed < 20) break
  }
}

/** Pixels of a thin line that only touch at their corners get a pixel in between. */
function connectCorners({ colors, labels, paints, width, height, transparent }: Picture, first: number) {
  const distanceTo = (label: number, p: number) => {
    const color: Rgb = [colors[p * 4], colors[p * 4 + 1], colors[p * 4 + 2]]
    return distance2(paints[label] as Rgb, color)
  }
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const p = y * width + x
      for (const [a, b, c, d] of [
        [p, p + width + 1, p + 1, p + width],
        [p + 1, p + width, p, p + width + 1],
      ]) {
        const label = labels[a]
        if (label < first || label === transparent || labels[b] !== label) continue
        if (labels[c] === label || labels[d] === label) continue
        if (labels[c] === transparent || labels[d] === transparent) continue
        labels[distanceTo(label, c) < distanceTo(label, d) ? c : d] = label
      }
    }
  }
}

/** Changes `labels` and adds to `paints`. */
export function restoreDetails(picture: Picture, blur: number, level: DetailLevel) {
  const first = picture.paints.length
  const findColor = makeColorFinder(picture.paints, level.similar, picture.transparent)
  correctColors(picture, findColor)
  // Beside the strongest details there can be weaker ones.
  for (let round = 0; round < 2; round++) {
    const found = addDetails(picture, findColor, blur, level)
    settle(picture, level.contrast)
    if (!found) break
  }
  connectCorners(picture, first)
}
