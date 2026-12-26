// Small helpers for traced shapes: where they are, and how to move them.
import { around, type Box, isBackdrop } from '../scene/groupShapes.ts'
import type { Point } from './fitCurve.ts'
import type { Shape } from './trace.ts'

export const pointsOf = ({ outlines }: Shape) =>
  outlines.flatMap(({ start, segments }) => [start, ...segments.flat()])

const boxes = new WeakMap<Shape, Box>()

export function boxOf(shape: Shape): Box {
  let box = boxes.get(shape)
  if (!box) {
    box = around(pointsOf(shape).map(([x, y]): Box => [x, y, 0, 0]))
    boxes.set(shape, box)
  }
  return box
}

/** Roughly how much of the picture it covers. */
export function areaOf({ outlines }: Shape) {
  let sum = 0
  for (const { start, segments } of outlines) {
    let [x, y] = start
    for (const points of [...segments, [start]]) {
      const [nextX, nextY] = points[points.length - 1]
      sum += (x * nextY - nextX * y) / 2
      ;[x, y] = [nextX, nextY]
    }
  }
  return Math.abs(sum)
}

/** The shape in the coordinates of the picture, as the d of an SVG path. */
export function pathData({ outlines }: Shape) {
  const write = (point: Point) => point.map((value) => Math.round(value * 100) / 100).join(' ')
  return outlines
    .map(({ start, segments }) => {
      const parts = segments.map((points) => (points.length === 1 ? 'L' : 'C') + points.map(write).join(' '))
      return `M${write(start)}${parts.join('')}Z`
    })
    .join('')
}

/** Moves every point. The move may turn and resize, but not stretch. */
export function moveShape({ paint, outlines }: Shape, move: (point: Point) => Point): Shape {
  return {
    paint: typeof paint === 'string' ? paint : { ...paint, start: move(paint.start), end: move(paint.end) },
    outlines: outlines.map(({ start, segments, ...rest }) => ({
      ...rest,
      start: move(start),
      segments: segments.map((points) => points.map(move)) as typeof segments,
    })),
  }
}

/** Everything but the shapes at the bottom that fill the whole picture. */
export function withoutBackdrop(shapes: Shape[], width: number, height: number) {
  // A round logo may be as wide as the picture, but leaves its corners free.
  const first = shapes.findIndex(
    (shape) => !isBackdrop(boxOf(shape), width, height) || areaOf(shape) < 0.85 * width * height,
  )
  return first === -1 ? [] : shapes.slice(first)
}

export const countPaints = (shapes: Shape[]) => ({
  shapes: shapes.length,
  colors: new Set(shapes.map(({ paint }) => paint).filter((p) => typeof p === 'string')).size,
  gradients: shapes.filter(({ paint }) => typeof paint !== 'string').length,
})

/** Whether the numbers of the shapes still mean the same shapes, as when only the artboard changed. */
export const isSameTrace = (a: Shape[], b: Shape[]) =>
  a.length === b.length &&
  a.every((shape, i) => {
    if (typeof shape.paint !== typeof b[i].paint) return false
    if (typeof shape.paint === 'string' && shape.paint !== b[i].paint) return false
    const box = boxOf(b[i])
    return boxOf(shape).every((value, side) => Math.abs(value - box[side]) < 1)
  })
