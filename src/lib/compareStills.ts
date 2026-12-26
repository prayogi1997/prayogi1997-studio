// Compares small pictures of frames: for a smooth loop, and for variations that are too much alike.

/** How strongly the pixels differ, from 0 to 255 on average. Transparent pixels count as black. */
export function getDifference(a: ImageData, b: ImageData) {
  let sum = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const [alphaA, alphaB] = [a.data[i + 3], b.data[i + 3]]
    sum += Math.abs(alphaA - alphaB)
    for (let c = 0; c < 3; c++) sum += Math.abs(a.data[i + c] * alphaA - b.data[i + c] * alphaB) / 255
  }
  return sum / a.data.length
}

/** True when there is nothing to see but one color. */
export function isBlank({ data }: ImageData) {
  let different = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8 && data[3] < 8) continue
    if ([0, 1, 2, 3].some((c) => Math.abs(data[i + c] - data[c]) > 10)) different++
  }
  return different < data.length / 4 / 2000
}

/** The part of the pixels that is see-through. */
export function getTransparency({ data }: ImageData) {
  let count = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) count++
  return count / (data.length / 4)
}

/** Whether the jump from the last frame to the first is like any other step of the animation. */
export function isSmoothLoop(first: ImageData, second: ImageData, beforeLast: ImageData, last: ImageData) {
  const step = Math.max(getDifference(first, second), getDifference(beforeLast, last))
  return getDifference(last, first) <= step * 2.5 + 0.15
}

// --- Variations -----------------------------------------------------------------------------------
/** Width and height of the pictures that are compared. */
export const PRINT_SIZE = 32
/** Other colors give 0.98 or more, other words 0.7 or less. */
const SAME_EDGES = 0.95
const SAME_COLORS = 25

export interface Print {
  /** How much every pixel differs from the next one, to the right and downwards. */
  edges: number[]
  pixels: Uint8ClampedArray
}

/** What a small picture of PRINT_SIZE looks like. */
export function readPrint({ data }: ImageData): Print {
  const pixels = new Uint8ClampedArray(data)
  for (let i = 0; i < pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) pixels[i + c] = (pixels[i + c] * pixels[i + 3]) / 255
  }
  const edges: number[] = []
  // The root makes strong and weak contrasts, as in other colors, more alike.
  const compare = (a: number, b: number) =>
    Math.sqrt(Math.max(...[0, 1, 2, 3].map((c) => Math.abs(pixels[a * 4 + c] - pixels[b * 4 + c]))))
  for (let y = 0; y < PRINT_SIZE; y++) {
    for (let x = 0; x < PRINT_SIZE; x++) {
      const i = y * PRINT_SIZE + x
      edges.push(x + 1 < PRINT_SIZE ? compare(i, i + 1) : 0)
      edges.push(y + 1 < PRINT_SIZE ? compare(i, i + PRINT_SIZE) : 0)
    }
  }
  return { edges, pixels }
}

/** 1 when both have their edges at the same places. */
function correlate(a: number[], b: number[]) {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const [meanA, meanB] = [mean(a), mean(b)]
  let [both, onlyA, onlyB] = [0, 0, 0]
  a.forEach((value, i) => {
    both += (value - meanA) * (b[i] - meanB)
    onlyA += (value - meanA) ** 2
    onlyB += (b[i] - meanB) ** 2
  })
  if (!onlyA || !onlyB) return onlyA === onlyB ? 1 : 0 // empty pictures
  return both / Math.sqrt(onlyA * onlyB)
}

/** `same`: hard to tell apart. `recolored`: the same picture in other colors. */
export function comparePrints(a: Print, b: Print): 'same' | 'recolored' | null {
  if (correlate(a.edges, b.edges) < SAME_EDGES) return null
  // A small object matters as much as a large one, so only the tenth that differs most counts.
  const differences: number[] = []
  for (let i = 0; i < a.pixels.length; i += 4) {
    differences.push(Math.max(...[0, 1, 2, 3].map((c) => Math.abs(a.pixels[i + c] - b.pixels[i + c]))))
  }
  const most = differences.sort((x, y) => y - x).slice(0, Math.ceil(differences.length / 10))
  return most.reduce((sum, value) => sum + value, 0) / most.length < SAME_COLORS ? 'same' : 'recolored'
}
