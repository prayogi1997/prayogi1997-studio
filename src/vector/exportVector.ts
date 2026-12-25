import type { Point } from './fitCurve.ts'
import type { FlatPicture } from './flatten.ts'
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
  { width, height, background }: FlatPicture,
  artboard: Artboard,
): VectorFile {
  const board = getArtboard(width, height, artboard)
  const scale = Math.min(board.width / width, board.height / height)
  const left = (board.width - width * scale) / 2
  const top = (board.height - height * scale) / 2
  // Nothing may stick out of the artboard.
  const place = ([x, y]: Point): Point => [
    left + Math.min(width, Math.max(0, x)) * scale,
    top + Math.min(height, Math.max(0, y)) * scale,
  ]

  const svg: string[] = []
  const eps: string[] = []
  // The background color fills the margins when the artboard has another shape.
  if (background && Math.max(left, top) > 0.01) {
    svg.push(`<path fill="${background}" d="M0 0H${board.width}V${board.height}H0Z"/>`)
    eps.push(epsColor(background), `0 0 m ${board.width} 0 l ${board.width} ${board.height} l`)
    eps.push(`0 ${board.height} l h f`)
  }
  for (const { color, outlines } of shapes) {
    const onSvg = (point: Point) => place(point).map(number).join(' ')
    // PostScript counts from the bottom up.
    const onEps = (point: Point) => {
      const [x, y] = place(point)
      return `${number(x)} ${number(board.height - y)}`
    }
    let path = ''
    eps.push(epsColor(color))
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
    svg.push(`<path fill="${color}" d="${path}"/>`)
    eps.push('f')
  }

  return {
    ...board,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${board.width}" height="${board.height}" viewBox="0 0 ${board.width} ${board.height}">\n${svg.join('\n')}\n</svg>\n`,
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

function epsColor(hex: string) {
  const parts = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return `${parts.map((part) => part.toFixed(4)).join(' ')} rgb`
}
