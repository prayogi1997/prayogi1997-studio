// Turns an SVG file into a scene. The browser measures the shapes in a frame without scripts.
import { parseColor } from '../lib/colors'
import { around, type Box, groupShapes, isBackdrop } from './groupShapes'
import { type Layer, type Scene, spread } from './scene'

const SVG = 'http://www.w3.org/2000/svg'
const DEFINITIONS =
  'defs,linearGradient,radialGradient,clipPath,mask,pattern,filter,symbol,marker'
const UNWANTED = 'script,foreignObject,metadata,title,desc,iframe,audio,video,animate,animateTransform,animateMotion,set'
/** With more parts than this, parts that touch each other become one layer. */
const MOST_PARTS = 12
const DEFAULT_LENGTH = 0.8
const DEFAULT_GAP = 0.25

const NOT_SVG = 'This file could not be opened as an SVG.'

/** Removes scripts, addresses on the internet, and notes of drawing programs. */
function clean(root: Element) {
  for (const element of root.querySelectorAll(UNWANTED)) element.remove()
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (element.namespaceURI !== SVG) {
      element.remove()
      continue
    }
    for (const { name, value, localName, prefix } of [...element.attributes]) {
      if (localName === 'href') {
        element.removeAttribute(name)
        if (/^\s*(#|data:image\/)/i.test(value)) element.setAttribute('href', value.trim())
      } else if ((prefix && prefix !== 'xml') || /^(on|data-)/i.test(name)) {
        if (localName === 'label') element.setAttribute('aria-label', value)
        element.removeAttribute(name)
      }
    }
    if (element.localName === 'image' && !element.hasAttribute('href')) element.remove()
  }
}

function readSize(root: Element) {
  const view = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  if (view?.length === 4 && view.every(Number.isFinite) && view[2] > 0 && view[3] > 0) return view
  const [width, height] = ['width', 'height'].map((name) => parseFloat(root.getAttribute(name) ?? ''))
  return width > 0 && height > 0 ? [0, 0, width, height] : [0, 0, 300, 150]
}

/** Shows an SVG in a hidden frame, where its styles touch nothing else and no script can run. */
async function openHidden<T>(view: number[], content: string, use: (svg: SVGSVGElement) => T) {
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:1000px;height:1000px;border:0'
  const height = (1000 * view[3]) / view[2]
  frame.srcdoc = `<!doctype html><style>body{margin:0}</style><svg xmlns="${SVG}" style="display:block" width="1000" height="${height}" viewBox="${view.join(' ')}">${content}</svg>`
  try {
    await new Promise((resolve) => {
      frame.onload = resolve
      document.body.append(frame)
    })
    return use(frame.contentDocument!.querySelector('svg')!)
  } finally {
    frame.remove()
  }
}

/** Writes the rules of style sheets into the elements. A second style sheet slows rendering down. */
function inlineStyles(svg: SVGSVGElement) {
  const sheets = [...svg.querySelectorAll('style')]
  const collected = new Map<SVGElement, string>()
  for (const { sheet } of sheets) {
    for (const rule of sheet?.cssRules ?? []) {
      if (!('selectorText' in rule)) continue
      const { selectorText, style } = rule as CSSStyleRule
      for (const element of svg.querySelectorAll<SVGElement>(selectorText)) {
        collected.set(element, `${collected.get(element) ?? ''}${style.cssText}`)
      }
    }
  }
  for (const [element, css] of collected) {
    element.setAttribute('style', css + (element.getAttribute('style') ?? ''))
    element.removeAttribute('class')
  }
  for (const sheet of sheets) sheet.remove()
}

const toMarkup = (element: Element) =>
  new XMLSerializer().serializeToString(element).replaceAll(` xmlns="${SVG}"`, '')

const shellOf = (element: Element) => {
  const [open, close] = toMarkup(element.cloneNode() as Element).split(/(?=<\/)|\/>$/)
  return close?.startsWith('</') ? [open, close] : [`${open}>`, `</${element.tagName}>`]
}

interface Part {
  art: string
  box: Box
  name: string
  /** The one color that it fills the whole picture with. */
  fills?: string
}

function readParts(svg: SVGSVGElement, view: number[]): Part[] {
  const scale = 1000 / view[2]
  const measure = (element: Element): Box => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return [left / scale, top / scale, width / scale, height / scale]
  }
  let parent: Element = svg
  let [before, after] = ['', '']
  const visible = () => [...parent.children].filter((child) => !child.matches(DEFINITIONS))
  // Drawing programs often put everything into one group.
  while (visible().length === 1 && visible()[0].matches('g,svg,a') && visible()[0].children.length) {
    parent = visible()[0]
    const [open, close] = shellOf(parent)
    before += open
    after = close + after
  }
  const findFill = (element: Element, box: Box) => {
    if (!isBackdrop(box, view[2], view[3]) || !(element instanceof element.ownerDocument.defaultView!.SVGGeometryElement)) return
    const style = getComputedStyle(element)
    const color = parseColor(style.fill)
    if (!color || color.alpha || style.opacity !== '1') return
    const matrix = element.getScreenCTM()?.inverse()
    for (const x of [0.5, 25, 50, 75, 99.5]) {
      for (const y of [0.5, 25, 50, 75, 99.5]) {
        const point = new DOMPoint((x / 100) * 1000, (y / 100) * view[3] * scale).matrixTransform(matrix)
        if (!element.isPointInFill(point)) return
      }
    }
    return color.hex
  }
  return visible().flatMap((element) => {
    const box = measure(element)
    if (!(box[2] > 0 || box[3] > 0) || getComputedStyle(element).display === 'none') return []
    const name = element.getAttribute('aria-label') ?? element.id.replace(/_x[\da-f]{2}_|[-_]+/gi, ' ')
    return { art: before + toMarkup(element) + after, box, name: name.trim(), fills: findFill(element, box) }
  })
}

function toLayers(parts: Part[], [, , width, height]: number[]): Layer[] {
  const groups =
    parts.length > 1 && parts.length <= MOST_PARTS && parts.some(({ name }) => name)
      ? parts.map((_, i) => [i])
      : groupShapes(parts.map(({ box }) => box), width, height)
  return groups.map((group, i) => ({
    ...{ layer: (group.length === 1 && parts[group[0]].name.slice(0, 40)) || `Layer ${i + 1}` },
    ...{ preset: 'pop' as const, start: 0, length: DEFAULT_LENGTH },
    box: around(group.map((part) => parts[part].box)).map((n) => Math.round(n * 100) / 100) as Box,
    art: group.map((part) => parts[part].art).join(''),
  }))
}

/** Throws an error with a readable message. */
export async function readSvg(text: string): Promise<Scene> {
  // Some programs write their files with names that only they know.
  const file = new DOMParser().parseFromString(text.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?[^>]*>/i, ''), 'image/svg+xml')
  const root = file.documentElement
  if (root.localName !== 'svg' || root.namespaceURI !== SVG || file.querySelector('parsererror')) throw new Error(NOT_SVG)
  clean(root)
  const view = readSize(root)
  // Colors on the outside, such as <svg fill="none">, belong to everything inside.
  const group = file.createElementNS(SVG, 'g')
  for (const { name, value } of [...root.attributes]) {
    if (!/^(xmlns|id$|x$|y$|width|height|viewBox|version|class|style|xml:|preserve)/.test(name)) group.setAttribute(name, value)
  }
  group.append(...root.childNodes)
  const [defs, parts] = await openHidden(view, toMarkup(group), (svg) => {
    inlineStyles(svg)
    const found = readParts(svg, view)
    const definitions = [...svg.querySelectorAll(DEFINITIONS)].filter((element) => !element.parentElement!.closest(DEFINITIONS))
    const inside = definitions.map((element) => (element.localName === 'defs' ? [...element.children].map(toMarkup).join('') : toMarkup(element)))
    return [inside.join(''), found] as const
  })
  if (!parts.length) throw new Error('This SVG has nothing to show.')

  const background = parts.length > 1 ? (parts[0].fills ?? null) : null
  const layers = toLayers(background ? parts.slice(1) : parts, view)
  // Everything starts at 0, whatever the viewBox says.
  const isMoved = view[0] !== 0 || view[1] !== 0
  const moved = layers.map((layer) =>
    isMoved ? { ...layer, art: `<g transform="translate(${-view[0]} ${-view[1]})">${layer.art}</g>` } : layer,
  )
  const isFull = layers.some(({ box }) => isBackdrop(box, view[2], view[3]))
  return {
    ...{ width: view[2], height: view[3], background, size: isFull ? 1 : 0.85, leave: false, defs },
    layers: spread(moved, DEFAULT_GAP),
  }
}

/** The parts of one layer as layers, or undefined when it has only one. */
export async function splitLayer({ width, height, defs }: Scene, layer: Layer) {
  const view = [0, 0, width, height]
  const parts = await openHidden(view, `<defs>${defs}</defs>${layer.art}`, (svg) => readParts(svg, view))
  if (parts.length < 2) return
  const layers = toLayers(parts, view)
  return layers.map((part, i): Layer => ({
    ...part,
    ...{ preset: layer.preset, start: layer.start, length: layer.length },
    layer: /^Layer \d+$/.test(part.layer) ? `${layer.layer} ${i + 1}`.slice(0, 40) : part.layer,
  }))
}
