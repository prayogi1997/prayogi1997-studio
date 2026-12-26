/** Left, top, width and height. */
export type Box = [number, number, number, number]

const MOST_LAYERS = 12
const FEWEST_LAYERS = 3

export const touches = (a: Box, b: Box, gap = 0) =>
  a[0] < b[0] + b[2] + gap &&
  b[0] < a[0] + a[2] + gap &&
  a[1] < b[1] + b[3] + gap &&
  b[1] < a[1] + a[3] + gap

export function around(boxes: Box[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y, width, height] of boxes) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + width)
    bottom = Math.max(bottom, y + height)
  }
  return [left, top, right - left, bottom - top]
}

/** Covers the whole picture, or almost. */
export const isBackdrop = (box: Box, width: number, height: number) =>
  box[2] > width * 0.9 && box[3] > height * 0.9

/**
 * Puts shapes that lie on each other into one layer. Shapes are given from the bottom up, and the
 * picture looks the same when the layers are drawn one after another.
 */
function stack(list: number[], boxes: Box[], isApart: (i: number) => boolean) {
  const layers: number[][] = []
  for (const i of list) {
    // Only the topmost layer that it touches may take it. A lower one would hide it.
    const layer = isApart(i)
      ? undefined
      : layers.findLast((others) => others.some((other) => touches(boxes[i], boxes[other])))
    if (!layer || isApart(layer[0])) layers.push([i])
    else layer.push(i)
  }
  return layers
}

/** Numbers of the shapes in each layer, from the bottom up. */
export function groupShapes(boxes: Box[], width: number, height: number) {
  const isApart = (i: number) => isBackdrop(boxes[i], width, height)
  let layers = stack([...boxes.keys()], boxes, isApart)

  // A logo is often one shape with everything else on it. Then its base becomes a layer.
  for (let round = 0; round < 6; round++) {
    const own = layers.filter((layer) => !isApart(layer[0]))
    const largest = own.reduce((a, b) => (b.length > a.length ? b : a), own[0] ?? [])
    if (own.length >= FEWEST_LAYERS || largest.length < 2) break
    const [base, ...rest] = largest
    const parts = [[base], ...stack(rest, boxes, isApart)]
    layers = layers.flatMap((layer) => (layer === largest ? parts : [layer]))
  }

  // Neighbors in the order of drawing can always be joined.
  while (layers.length > MOST_LAYERS) {
    const areas = layers.map((layer) => around(layer.map((i) => boxes[i])))
    let [best, smallest] = [1, Infinity]
    for (let i = 1; i < layers.length; i++) {
      const [, , w, h] = around([areas[i - 1], areas[i]])
      if (w * h < smallest && !isApart(layers[i - 1][0])) [best, smallest] = [i, w * h]
    }
    layers.splice(best - 1, 2, [...layers[best - 1], ...layers[best]])
  }
  return layers
}
