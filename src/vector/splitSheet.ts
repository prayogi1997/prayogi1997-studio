// Finds the separate drawings in one picture, such as the icons on a sheet.
import { around, type Box, touches } from '../scene/groupShapes.ts'
import { exportVector, type VectorFile } from './exportVector.ts'
import type { Artboard } from './options.ts'
import { boxOf, moveShape, withoutBackdrop } from './shapes.ts'
import type { Shape } from './trace.ts'

export interface Drawing {
  shapes: Shape[]
  box: Box
}

/** Smaller than this part of the largest one, it is a dot that belongs to its neighbor. */
const SMALLEST = 0.02
const MARGIN = 0.08

const distance = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a[0] - b[0] - b[2], b[0] - a[0] - a[2]),
    Math.max(0, a[1] - b[1] - b[3], b[1] - a[1] - a[3]),
  )

/** `gap`: drawings that are closer than this part of the picture belong together. */
export function findDrawings(all: Shape[], width: number, height: number, gap: number): Drawing[] {
  const shapes = withoutBackdrop(all, width, height)
  const boxes = shapes.map(boxOf)
  const space = gap * Math.max(width, height)
  const group = shapes.map((_, i) => i)
  const find = (i: number): number => {
    while (group[i] !== i) i = group[i] = group[group[i]]
    return i
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = 0; j < i; j++) if (touches(boxes[i], boxes[j], space)) group[find(i)] = find(j)
  }
  const members = new Map<number, number[]>()
  shapes.forEach((_, i) => members.set(find(i), [...(members.get(find(i)) ?? []), i]))
  let found = [...members.values()].map((list) => ({ list, box: around(list.map((i) => boxes[i])) }))

  const size = ({ box }: { box: Box }) => box[2] * box[3]
  const largest = Math.max(0, ...found.map(size))
  const main = found.filter((drawing) => size(drawing) >= largest * SMALLEST)
  for (const small of found.filter((drawing) => !main.includes(drawing))) {
    const near = main.reduce((a, b) => (distance(b.box, small.box) < distance(a.box, small.box) ? b : a))
    near.list.push(...small.list)
    near.box = around([near.box, small.box])
  }
  found = main

  // In reading order: a row ends where the next drawing starts below the middle of the first one.
  const rows: (typeof found)[] = []
  for (const drawing of found.sort((a, b) => a.box[1] + a.box[3] / 2 - b.box[1] - b.box[3] / 2)) {
    const row = rows.at(-1)
    const middle = drawing.box[1] + drawing.box[3] / 2
    if (row && middle < row[0].box[1] + row[0].box[3]) row.push(drawing)
    else rows.push([drawing])
  }
  return rows
    .flatMap((row) => row.sort((a, b) => a.box[0] - b.box[0]))
    .map(({ list, box }) => ({ box, shapes: list.sort((a, b) => a - b).map((i) => shapes[i]) }))
}

/** One drawing on its own artboard, without a background. */
export function exportDrawing({ shapes, box }: Drawing, artboard: Artboard): VectorFile {
  const margin = Math.max(box[2], box[3]) * MARGIN
  const moved = shapes.map((shape) => moveShape(shape, ([x, y]) => [x - box[0] + margin, y - box[1] + margin]))
  const picture = { width: box[2] + 2 * margin, height: box[3] + 2 * margin, background: null }
  return exportVector(moved, picture, artboard)
}
