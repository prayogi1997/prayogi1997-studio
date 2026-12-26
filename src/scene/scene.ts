// A picture in layers, each with its own animation. It is stored as an ordinary draw() script, so
// the preview, the history, project files and both renderers need to know nothing about it.
import type { Box } from './groupShapes.ts'
import runtime from './sceneRuntime.js?raw'

export const LAYER_PRESETS = ['none', 'fade', 'pop', 'bounce', 'draw', 'morph', 'parallax'] as const
export type LayerPreset = (typeof LAYER_PRESETS)[number]

export interface Layer {
  /** Its name. Not called "name", because Quick edit shows those as texts of the video. */
  layer: string
  preset: LayerPreset
  /** Both in seconds. */
  start: number
  length: number
  box: Box
  /** SVG elements. */
  art: string
}

export interface Scene {
  width: number
  height: number
  /** #rrggbb, or null when the video decides. */
  background: string | null
  /** 1 fills the video, up to its first edge. */
  size: number
  /** At the end, everything leaves the way it came. Then the video can repeat. */
  leave: boolean
  /** Gradients and other things that the layers refer to. */
  defs: string
  /** From the bottom up. */
  layers: Layer[]
}

const START = '// ===== ADEGAN VEKTOR: atur di tab Layer ====='
const END = '// ===== AKHIR ADEGAN ====='

const quote = (text: string) =>
  `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\s*[\r\n]+\s*/g, ' ').replace(/<\/(?=script|style)/gi, '<\\/')}'`
const unquote = (text: string) => text.replace(/\\(.)/g, '$1')

function writeData({ defs, layers, ...scene }: Scene) {
  const rows = layers.map(({ art: _, ...layer }) => `    ${JSON.stringify(layer)}`)
  const settings = JSON.stringify(scene, null, 2).replace(/\n}$/, '')
  return `${START}
const SCENE = ${settings},
  "layers": [
${rows.join(',\n')}
  ]
}
const DEFS = ${quote(defs)}
const ART = [
${layers.map(({ art }) => `  ${quote(art)},`).join('\n')}
]
${END}`
}

/** The code of a scene. With `code`, only its data is replaced and the rest stays as it is. */
export function writeScene(scene: Scene, code?: string) {
  const data = writeData(scene)
  const [start, end] = [code?.indexOf(START) ?? -1, code?.indexOf(END) ?? -1]
  if (!code || start < 0 || end < start) return `${data}\n\n${runtime.replace(/\r\n/g, '\n')}`
  return code.slice(0, start) + data + code.slice(end + END.length)
}

/** Undefined when the code is something else, or was changed so that it cannot be read. */
export function readScene(code: string): Scene | undefined {
  const [start, end] = [code.indexOf(START), code.indexOf(END)]
  if (start < 0 || end < start) return
  const data = code.slice(start, end).replace(/\r\n/g, '\n')
  const parts = data.match(/const SCENE = (\{[\s\S]*?\n\})\nconst DEFS = '(.*)'\nconst ART = \[\n([\s\S]*)\n\]/)
  if (!parts) return
  try {
    const scene = JSON.parse(parts[1])
    const art = parts[3] ? parts[3].split('\n').map((line) => unquote(line.trim().slice(1, -2))) : []
    if (!Array.isArray(scene.layers) || scene.layers.length !== art.length) return
    const layers = scene.layers.map((layer: Layer, i: number) => ({ ...layer, art: art[i] }))
    return { ...scene, defs: unquote(parts[2]), layers }
  } catch {
    return
  }
}

const LONGEST_ENTRANCE = 3

/** Lets the layers appear one after another, from the bottom up. */
export function spread(layers: Layer[], gap: number): Layer[] {
  const step = Math.min(gap, LONGEST_ENTRANCE / Math.max(1, layers.length - 1))
  return layers.map((layer, i) => ({ ...layer, start: Math.round(i * step * 100) / 100 }))
}

/** Puts these layers together, at the place of the topmost one. */
export function joinLayers(layers: Layer[], chosen: ReadonlySet<number>, box: Box): Layer[] {
  const top = Math.max(...chosen)
  const parts = layers.filter((_, i) => chosen.has(i))
  const joined = { ...layers[top], start: Math.min(...parts.map(({ start }) => start)), box, art: parts.map(({ art }) => art).join('') }
  return layers.flatMap((layer, i) => (i === top ? [joined] : chosen.has(i) ? [] : [layer]))
}
