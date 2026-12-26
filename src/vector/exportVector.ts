import type { Point } from './fitCurve.ts'
import type { FlatPicture } from './flatten.ts'
import { colorAtOffset, type Gradient, offsetAt, type Rgb } from './gradient.ts'
import { type Artboard, getArtboard } from './options.ts'
import type { Shape } from './trace.ts'

export interface VectorFile {
  svg: string
  eps: string
  /** Artboard size in points. */
  width: number
  height: number
}

const number = (value: number) => String(Math.round(value * 100) / 100)

/** Writes the shapes as SVG and as EPS, scaled to fill the artboard. */
export function exportVector(
  shapes: Shape[],
  { width, height, background }: Pick<FlatPicture, 'width' | 'height' | 'background'>,
  artboard: Artboard,
  /** Cut shapes at the edge with a clipping path. Otherwise their points are moved to the edge. */
  isClipped = false,
): VectorFile {
  const board = getArtboard(width, height, artboard)
  const scale = Math.min(board.width / width, board.height / height)
  const left = (board.width - width * scale) / 2
  const top = (board.height - height * scale) / 2
  const placeFreely = ([x, y]: Point): Point => [left + x * scale, top + y * scale]
  // Nothing may stick out of the artboard.
  const placeInside = ([x, y]: Point): Point => [
    left + Math.min(width, Math.max(0, x)) * scale,
    top + Math.min(height, Math.max(0, y)) * scale,
  ]
  const place = isClipped ? placeFreely : placeInside

  const definitions: string[] = []
  const svg: string[] = []
  const eps: string[] = []
  // The background color fills the margins when the artboard has another shape.
  if (background && Math.max(left, top) > 0.01) {
    svg.push(`<path fill="${background}" d="M0 0H${board.width}V${board.height}H0Z"/>`)
    eps.push(epsColor(background), `0 0 m ${board.width} 0 l ${board.width} ${board.height} l`)
    eps.push(`0 ${board.height} l h f`)
  }
  for (const { paint, outlines } of shapes) {
    const onSvg = (point: Point) => place(point).map(number).join(' ')
    // PostScript counts from the bottom up.
    const onEps = (point: Point) => {
      const [x, y] = place(point)
      return `${number(x)} ${number(board.height - y)}`
    }
    let path = ''
    if (typeof paint === 'string') eps.push(epsColor(paint))
    else eps.push('gsave')
    for (const { start, segments } of outlines) {
      path += `M${onSvg(start)}`
      eps.push(`${onEps(start)} m`)
      for (const points of segments) {
        path += (points.length === 1 ? 'L' : 'C') + points.map(onSvg).join(' ')
        eps.push(`${points.map(onEps).join(' ')} ${points.length === 1 ? 'l' : 'c'}`)
      }
      path += 'Z'
      eps.push('h')
    }
    if (typeof paint === 'string') {
      svg.push(`<path fill="${paint}" d="${path}"/>`)
      eps.push('f')
      continue
    }
    const id = `g${definitions.length + 1}`
    const gradient = { ...paint, start: placeFreely(paint.start), end: placeFreely(paint.end) }
    definitions.push(svgGradient(id, gradient))
    svg.push(`<path fill="url(#${id})" d="${path}"/>`)
    const points = outlines.flatMap(({ start, segments }) => [start, ...segments.flat()]).map(place)
    eps.push('clip newpath', ...epsGradient(gradient, points, board.height), 'grestore')
  }

  if (isClipped) {
    definitions.push(`<clipPath id="tile"><path d="M0 0H${board.width}V${board.height}H0Z"/></clipPath>`)
    svg.unshift('<g clip-path="url(#tile)">')
    svg.push('</g>')
    eps.unshift(`0 0 m ${board.width} 0 l ${board.width} ${board.height} l 0 ${board.height} l h clip newpath`)
  }

  return {
    ...board,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${board.width}" height="${board.height}" viewBox="0 0 ${board.width} ${board.height}">\n${definitions.length ? `<defs>\n${definitions.join('\n')}\n</defs>\n` : ''}${svg.join('\n')}\n</svg>\n`,
    // Only basic PostScript: filled RGB paths, no transparency, fonts or pictures.
    eps: `%!PS-Adobe-3.0 EPSF-3.0
%%BoundingBox: 0 0 ${board.width} ${board.height}
%%HiResBoundingBox: 0 0 ${board.width} ${board.height}
%%Creator: Prayogi1997 Image to Vector
%%LanguageLevel: 2
%%DocumentData: Clean7Bit
%%Pages: 1
%%EndComments
%%BeginProlog
/m {moveto} bind def
/l {lineto} bind def
/c {curveto} bind def
/h {closepath} bind def
/f {fill} bind def
/rgb {setrgbcolor} bind def
%%EndProlog
%%Page: 1 1
gsave
${eps.join('\n')}
grestore
showpage
%%Trailer
%%EOF
`,
  }
}

const toHex = (color: Rgb) =>
  '#' + color.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')

function svgGradient(id: string, { start, end, ratio, stops }: Gradient) {
  const [x1, y1, x2, y2] = [...start, ...end].map(number)
  const list = stops.map(
    ({ offset, color }) => `<stop offset="${number(offset)}" stop-color="${toHex(color)}"/>`,
  )
  if (ratio) {
    const [dx, dy] = [end[0] - start[0], end[1] - start[1]]
    const place =
      ratio > 0.99
        ? `cx="${x1}" cy="${y1}" r="${number(Math.hypot(dx, dy))}"`
        : `cx="0" cy="0" r="1" gradientTransform="matrix(${[dx, dy, -dy * ratio, dx * ratio, ...start].map(number).join(' ')})"`
    return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" ${place}>${list.join('')}</radialGradient>`
  }
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${list.join('')}</linearGradient>`
}

/**
 * Illustrator 8 and older PostScript have no gradients. This draws flat steps, clipped to the
 * shape, that are too small to see. Every step continues under the next, so no gaps show.
 */
function epsGradient(gradient: Gradient, points: Point[], boardHeight: number) {
  const { stops, ratio } = gradient
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const box = [least(xs), least(ys), -least(xs.map((x) => -x)), -least(ys.map((y) => -y))]

  let change = 0
  for (let i = 1; i < stops.length; i++) {
    change += Math.max(...stops[i].color.map((v, c) => Math.abs(v - stops[i - 1].color[c])))
  }
  const steps = Math.min(256, Math.max(8, Math.ceil(change / 1.5)))
  const first = stops[0].offset
  const offsetOf = (step: number) => first + ((1 - first) * step) / steps
  const output: string[] = []
  if (ratio) {
    // From the outside in. The outermost step fills everything.
    for (let step = steps - 1; step >= 0; step--) {
      output.push(epsColor(toHex(colorAtOffset(stops, offsetOf(step + 0.5)))))
      const [left, top, right, bottom] = box.map(number).map(Number)
      output.push(
        step === steps - 1
          ? `${left} ${number(boardHeight - top)} m ${right} ${number(boardHeight - top)} l ${right} ${number(boardHeight - bottom)} l ${left} ${number(boardHeight - bottom)} l h f`
          : epsEllipse(gradient, offsetOf(step + 1), boardHeight),
      )
    }
    return output
  }
  for (let step = 0; step < steps; step++) {
    const from = step === 0 ? -Infinity : offsetOf(step)
    const area = cutBox(box, ([x, y]) => offsetAt(gradient, x, y) - from)
    if (area.length < 3) continue
    output.push(epsColor(toHex(colorAtOffset(stops, offsetOf(step + 0.5)))))
    const corners = area.map(([x, y]) => `${number(x)} ${number(boardHeight - y)}`)
    output.push(corners.map((corner, i) => `${corner} ${i ? 'l' : 'm'}`).join(' ') + ' h f')
  }
  return output
}

/** All points of a round gradient up to this offset, as four curves. */
function epsEllipse({ start, end, ratio = 1 }: Gradient, offset: number, boardHeight: number) {
  const [dx, dy] = [(end[0] - start[0]) * offset, (end[1] - start[1]) * offset]
  const point = (along: number, across: number) =>
    `${number(start[0] + along * dx - across * ratio * dy)} ${number(boardHeight - (start[1] + along * dy + across * ratio * dx))}`
  const k = 0.5523 // makes a curve follow a quarter of a circle
  const quarters = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(
    ([a, b]) => `${point(a - b * k, b + a * k)} ${point(a * k - b, b * k + a)} ${point(-b, a)} c`,
  )
  return `${point(1, 0)} m ${quarters.join(' ')} h f`
}

const least = (values: number[]) => values.reduce((a, b) => Math.min(a, b), Infinity)

/** The part of a box (left, top, right, bottom) where `side` is positive. */
function cutBox([left, top, right, bottom]: number[], side: (point: Point) => number) {
  const corners: Point[] = [[left, top], [right, top], [right, bottom], [left, bottom]]
  const result: Point[] = []
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % 4]
    const [a, b] = [side(corner), side(next)]
    if (a >= 0) result.push(corner)
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b)
      result.push([corner[0] + (next[0] - corner[0]) * t, corner[1] + (next[1] - corner[1]) * t])
    }
  })
  return result
}

function epsColor(hex: string) {
  const parts = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return `${parts.map((part) => part.toFixed(4)).join(' ')} rgb`
}
