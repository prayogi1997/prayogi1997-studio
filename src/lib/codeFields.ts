// Finds the texts, colors and fonts in the user's code, so they can be changed without touching
// the code around them. When in doubt, something is left out: a wrong change breaks the video.
import { type Node, parse } from 'acorn'
import { parseColor, writeColor } from './colors.ts'

export type FieldKind = 'text' | 'color' | 'font'
type Quote = "'" | '"' | '`'
/** How a text has to be written at its place. */
type Writing = 'html' | 'css' | `js${Quote}` | `html-in-js${Quote}`

interface Range {
  start: number
  end: number
  writing?: Writing
}

export interface Field {
  id: string
  kind: FieldKind
  /** Name of the variable or property. Empty when the code gives none. */
  label: string
  /** Plain text, #rrggbb, or the name of a font. */
  value: string
  ranges: Range[]
}

interface Found extends Range {
  kind: FieldKind
  value: string
  label: string
  /** Has its own name in the code, so it stays apart from equal values. */
  isNamed: boolean
}

export class CodeSyntaxError extends Error {}

const HAS_LETTER = /\p{L}/u
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u
const COLOR = /#[0-9a-f]{3,8}(?![\w-])|\b(?:rgb|hsl)a?\([^()]*\)/gi
const COLOR_PROPERTY = /color|^background|^fill$|^stroke$|^border|shadow|^outline|^--/i
/** The first font of a list. */
const FAMILY = /^(\s*\\?["']?)([a-z][\w -]*\w)/i
/** What comes before the fonts in "bold 40px Arial". */
const FONT_SIZE = /(?:^|[\d.\s])(?:px|em|rem|pt|vw|vh|%)(?:\s*\/\s*[\d.]+\w*)?\s+(?=["'a-z])/i

/** WARNA_LATAR and warnaLatar become "Warna latar". */
function toLabel(name: string) {
  const words = name
    .replace(/^[-_$]+/, '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const blank = (text: string) => text.replace(/[^\n]/g, ' ')

// --- HTML ----------------------------------------------------------------------------------------
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' }

/** Undefined when the text has a character code that is not known here. */
function decodeHtml(text: string) {
  let isKnown = true
  const decoded = text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (_, name: string) => {
    if (name[0] !== '#') {
      if (!Object.hasOwn(ENTITIES, name)) isKnown = false
      return ENTITIES[name] ?? ''
    }
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    if (code > 0x10ffff) isKnown = false
    return isKnown ? String.fromCodePoint(code) : ''
  })
  return isKnown ? decoded.replace(/\s*\n\s*/g, ' ') : undefined
}

const encodeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\u00a0/g, '&nbsp;')

function encodeJs(text: string, quote: string) {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replaceAll(quote, `\\${quote}`)
  // "</script>" would end the script, and "${" would be read as code.
  return escaped.replace(/<\/(?=script)/gi, '<\\/').replace(/\$\{/g, quote === '`' ? '\\${' : '${')
}

function write(text: string, writing: Writing) {
  if (writing === 'html') return encodeHtml(text)
  if (writing === 'css') return text.replace(/["'\\<\n]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)
  const quote = writing.slice(-1)
  return encodeJs(writing.startsWith('html') ? encodeHtml(text) : text, quote)
}

type Add = (found: Partial<Found> & Pick<Found, 'kind' | 'start' | 'end' | 'value'>) => void

function addText(add: Add, raw: string, start: number, writing: Writing, label = '') {
  const from = raw.length - raw.trimStart().length
  const text = raw.trim()
  const value = decodeHtml(text)
  if (!value || !HAS_LETTER_OR_NUMBER.test(value)) return
  add({ kind: 'text', start: start + from, end: start + from + text.length, value, writing, label })
}

function addFont(add: Add, list: string, start: number, name = '') {
  const [, before, family] = list.match(FAMILY) ?? []
  if (!family || /^(inherit|initial|unset|revert|var|normal|bold|italic|px|em|rem|pt)$/i.test(family)) return
  const from = start + before.length
  add({
    ...{ kind: 'font', start: from, end: from + family.length, value: family },
    ...{ label: toLabel(name), isNamed: name !== '' },
  })
}

/** Colors anywhere in a value, but not in addresses such as url(#abc). */
function addColors(add: Add, value: string, start: number, label: string, isNamed = false) {
  const clean = value.replace(/url\([^)]*\)|href\s*=\s*\\?["'][^"']*/gi, blank)
  for (const match of clean.matchAll(COLOR)) {
    const color = parseColor(match[0])
    if (!color || match[0].includes('$')) continue
    const from = start + match.index
    add({ kind: 'color', start: from, end: from + match[0].length, value: color.hex, label, isNamed })
  }
}

function scanDeclarations(add: Add, css: string, start: number) {
  for (const match of css.matchAll(/(--[\w-]+|[a-z-]+)(\s*:\s*)([^;{}]*)(?=[;}]|$)/gi)) {
    const [, property, colon, value] = match
    const at = start + match.index + property.length + colon.length
    const name = property.startsWith('--') ? property : ''
    if (/^content$/i.test(property)) {
      const [, before, text] = value.match(/^(\s*["'])([^"'\\]*)["']\s*$/) ?? []
      if (text && HAS_LETTER.test(text)) addText(add, text, at + before.length, 'css')
      continue
    }
    if (/^font-family$|^--.*font/i.test(property)) addFont(add, value, at, name)
    else if (/^font$/i.test(property)) {
      const size = value.match(FONT_SIZE)
      if (size) addFont(add, value.slice(size.index! + size[0].length), at + size.index! + size[0].length)
    }
    const unquoted = value.replace(/"[^"]*"|'[^']*'/g, blank)
    const label = name ? toLabel(name) : ''
    addColors(add, unquoted, at, label, name !== '')
    if (!COLOR_PROPERTY.test(property)) continue
    for (const word of unquoted.replace(/\([^)]*\)/g, blank).matchAll(/(?<![\w-])[a-z]{3,}(?![\w(-])/gi)) {
      const color = parseColor(word[0])
      if (!color) continue
      const from = at + word.index
      add({ kind: 'color', start: from, end: from + word[0].length, value: color.hex, label, isNamed: !!name })
    }
  }
}

const scanCss = (add: Add, css: string, start: number) =>
  scanDeclarations(add, css.replace(/\/\*[\s\S]*?\*\/|url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, blank), start)

const ATTRIBUTE = /([\w:-]+)(\s*=\s*)("[^"]*"|'[^']*')/g

function scanTag(add: Add, tag: string, start: number) {
  for (const match of tag.matchAll(ATTRIBUTE)) {
    const [, name, equals, quoted] = match
    const at = start + match.index + name.length + equals.length + 1
    const value = quoted.slice(1, -1)
    if (/^style$/i.test(name)) scanDeclarations(add, value.replace(/url\([^)]*\)/g, blank), at)
    else if (/^font-family$/i.test(name)) addFont(add, value, at)
    else if (/^(fill|stroke|color|bgcolor|stop-color|flood-color|lighting-color)$/i.test(name)) {
      const color = parseColor(value)
      if (color) add({ kind: 'color', start: at, end: at + value.length, value: color.hex })
    }
  }
}

const HTML_PARTS =
  /<!--[\s\S]*?-->|<(script|style|title|textarea|noscript)\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/\1\s*>|<[/!?]?[a-z](?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+|</gi

function scanHtml(add: Add, html: string) {
  for (const match of html.matchAll(HTML_PARTS)) {
    const [whole, element, attributes, content] = match
    const start = match.index
    if (element) {
      const inside = start + 1 + element.length + attributes.length + 1
      if (/^style$/i.test(element)) scanCss(add, content, inside)
      const type = attributes.match(/\btype\s*=\s*["']?([\w/-]*)/i)?.[1] ?? ''
      if (/^script$/i.test(element) && /^(|module|(text|application)\/(java|ecma)script)$/i.test(type)) {
        scanScript(add, content, inside)
      }
    } else if (whole[0] !== '<') addText(add, whole, start, 'html')
    else if (/^<[a-z]/i.test(whole)) scanTag(add, whole, start)
  }
}

// --- JavaScript ----------------------------------------------------------------------------------
/** Functions that never show their text on the screen. */
const NOT_SHOWN =
  /^(addEventListener|removeEventListener|createElement|createElementNS|getContext|setAttribute|setAttributeNS|getAttribute|querySelector|querySelectorAll|getElementById|getElementsBy\w+|closest|matches|log|warn|error|info|\w*Error|replace|replaceAll|split|join|includes|startsWith|endsWith|indexOf|test|match|toLocale\w+|\w+Format|getPropertyValue|setProperty|RegExp|require|Function|fetch|getItem|setItem|postMessage|add|remove|toggle|contains|getUniformLocation|getAttribLocation|dispatchEvent|\w*Event|load|check)$/
const SHOWN = /^(fillText|strokeText|createTextNode)$/
const SHOWN_PROPERTY = /^(textContent|innerText)$/
const COLOR_NAME = /color|colour|warna|fillStyle|strokeStyle|^fill$|^stroke$|^background$/i
/** Holds a choice for the computer, such as textAlign or className. */
const SETTING_NAME =
  /(align|baseline|linecap|linejoin|mode|type|class|classname|id|key|easing|ease|cursor|display|target|src|href|url|locale|lang|layer|preset)$/i
const FONT_NAME = /font|typeface/i

/** Looks like something for the computer: sizes, functions, paths, addresses. */
const isCodeLike = (text: string) =>
  /[<>{}=;\\]|:\/\/|^[#.[/]|_|\b\d+(px|em|rem|deg|vw|vh|ms)\b|\b[a-z-]+\([^)]*\)?$/.test(text) ||
  /^[MLHVCSQTAZ]\s*[-.\d][MLHVCSQTAZmlhvcsqtaz\d\s,.eE+-]*$/.test(text)

/** Reads like words for people: "Promo Kopi" or "Halo", but not "middle". */
const isForPeople = (text: string) =>
  text.trim().length > 1 && /^[^\p{L}]*\p{Lu}|^[^\p{Script=Latin}]*[^\x00-\x7f]/u.test(text) && !isCodeLike(text)

// acorn's types do not allow looking at a node of any kind.
// biome-ignore lint: see above
type AnyNode = Node & Record<string, any>

const nameOf = (node: AnyNode | null | undefined): string =>
  node?.type === 'Identifier' || node?.type === 'PrivateIdentifier'
    ? node.name
    : node?.type === 'MemberExpression'
      ? nameOf(node.property)
      : typeof node?.value === 'string'
        ? node.value
        : ''

interface Place {
  /** Name of the variable or property that holds the value. */
  name: string
  /** Position in a list, starting at 1. 0 when it is not in one. */
  index: number
  use: 'value' | 'shown' | 'hidden'
}

function scanScript(add: Add, script: string, offset: number) {
  let program: AnyNode
  try {
    program = parse(script, {
      ...{ ecmaVersion: 'latest', sourceType: 'module' },
      ...{ allowReturnOutsideFunction: true, allowHashBang: true },
    }) as AnyNode
  } catch {
    try {
      program = parse(script, { ecmaVersion: 'latest', sourceType: 'script' }) as AnyNode
    } catch (error) {
      throw new CodeSyntaxError(String(error))
    }
  }

  /** Pieces of HTML and SVG in a string, as in svg.innerHTML = `<text>Halo</text>`. */
  function scanMarkup(raw: string, start: number, quote: Quote) {
    for (const match of raw.matchAll(/(?<!=)>([^<>]+)</g)) {
      if (/[\\{}]/.test(match[1]) || !HAS_LETTER.test(match[1])) continue
      addText(add, match[1], start + match.index + 1, `html-in-js${quote}`)
    }
    for (const match of raw.matchAll(/font-family\s*[=:]\s*/gi)) {
      const at = match.index + match[0].length
      addFont(add, raw.slice(at), start + at)
    }
    for (const match of raw.matchAll(/\b(fill|stroke|stop-color|color|background)(\s*[=:]\s*\\?["']?)([a-z]+)(?![\w(-])/gi)) {
      const color = parseColor(match[3])
      if (!color) continue
      const from = start + match.index + match[1].length + match[2].length
      add({ kind: 'color', start: from, end: from + match[3].length, value: color.hex })
    }
  }

  /** A string, or a part of one. `whole` is its text when nothing else is joined to it. */
  function scanString(raw: string, start: number, quote: Quote, place: Place, whole?: string) {
    const { name, index, use } = place
    if (use === 'hidden') return
    const label = name && toLabel(name) + (index ? ` ${index}` : '')
    const end = start + raw.length
    const color = whole !== undefined && parseColor(whole)
    if (color) {
      const isName = /^[a-z]+$/i.test(whole)
      // A word such as "red" can also be a name for something else.
      if (isName && !COLOR_NAME.test(name)) return
      const isNamed = !!name && !/^(fillStyle|strokeStyle|shadowColor|color|background\w*|fill|stroke)$/.test(name)
      add({ kind: 'color', start, end, value: color.hex, label: isNamed ? label : '', isNamed })
      return
    }
    if (/<\/?[a-z]/i.test(raw)) scanMarkup(raw, start, quote)
    const size = raw.match(FONT_SIZE)
    if (size) {
      const at = size.index! + size[0].length
      if (/font/i.test(name) || /^\s*[\w\s.]*\d*(px|em|rem|pt)\s/i.test(raw)) addFont(add, raw.slice(at), start + at)
      return
    }
    if (FONT_NAME.test(name)) {
      if (!/size|weight|style|ukuran|tebal/i.test(name)) addFont(add, raw, start, /^font(Family)?$/.test(name) && !index ? '' : label)
      return
    }
    addColors(add, raw, start, '')
    if (whole === undefined || !HAS_LETTER_OR_NUMBER.test(whole)) return
    if (use !== 'shown' && (!isForPeople(whole) || SETTING_NAME.test(name))) return
    if (use === 'shown' && /<\/?[a-z]/i.test(whole)) return
    add({ kind: 'text', start, end, value: whole, label, writing: `js${quote}`, isNamed: true })
  }

  const value = (name = '', index = 0): Place => ({ name, index, use: 'value' })
  const HIDDEN: Place = { name: '', index: 0, use: 'hidden' }

  function visit(node: AnyNode | null | undefined, place: Place) {
    if (!node) return
    switch (node.type) {
      case 'Literal':
        if (typeof node.value !== 'string') return
        scanString(script.slice(node.start + 1, node.end - 1), offset + node.start + 1, script[node.start] as Quote, place, node.value)
        return
      case 'TemplateLiteral': {
        const isWhole = node.quasis.length === 1
        for (const part of node.quasis) {
          const raw = script.slice(part.start, part.end)
          scanString(raw, offset + part.start, '`', place, isWhole ? part.value.cooked : undefined)
        }
        for (const inner of node.expressions) visit(inner, place.use === 'hidden' ? HIDDEN : value())
        return
      }
      case 'ExpressionStatement':
        if (!node.directive) visit(node.expression, value())
        return
      case 'VariableDeclarator':
        visit(node.init, value(nameOf(node.id)))
        return
      case 'AssignmentPattern':
        visit(node.right, value(nameOf(node.left)))
        return
      case 'AssignmentExpression': {
        const name = nameOf(node.left)
        visit(node.left.object, value())
        visit(node.right, { name: SHOWN_PROPERTY.test(name) ? '' : name, index: 0, use: SHOWN_PROPERTY.test(name) ? 'shown' : 'value' })
        return
      }
      case 'Property':
      case 'PropertyDefinition':
        if (node.computed) visit(node.key, HIDDEN)
        visit(node.value, place.use === 'hidden' ? HIDDEN : value(nameOf(node.key)))
        return
      case 'ArrayExpression':
        node.elements.forEach((item: AnyNode | null, i: number) => visit(item, { ...place, index: i + 1 }))
        return
      case 'BinaryExpression':
        if (node.operator !== '+') {
          visit(node.left, HIDDEN)
          visit(node.right, HIDDEN)
          return
        }
        visit(node.left, place)
        // Only the start of a joined list of fonts names the first font.
        visit(node.right, FONT_NAME.test(place.name) ? HIDDEN : place)
        return
      case 'LogicalExpression':
      case 'ConditionalExpression':
        if (node.test) visit(node.test, value())
        for (const branch of [node.left, node.right, node.consequent, node.alternate]) visit(branch, place)
        return
      case 'MemberExpression':
        visit(node.object, value())
        if (node.computed) visit(node.property, HIDDEN)
        return
      case 'CallExpression':
      case 'NewExpression': {
        const name = nameOf(node.callee)
        visit(node.callee, value())
        const [first, second] = node.arguments
        if (/^(setAttribute|setProperty)$/.test(name) && second) {
          visit(second, value(nameOf(first).replace(/^font-family$/, 'fontFamily')))
          return
        }
        if (name === 'addColorStop') return visit(second, value('color'))
        node.arguments.forEach((argument: AnyNode, i: number) => {
          const isCode = !/^(Literal|TemplateLiteral|BinaryExpression)$/.test(argument.type)
          if (SHOWN.test(name) && i === 0) visit(argument, { name: '', index: 0, use: 'shown' })
          else visit(argument, NOT_SHOWN.test(name) && !isCode ? HIDDEN : value())
        })
        return
      }
      case 'SwitchCase':
        for (const statement of node.consequent) visit(statement, value())
        return
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
        return
    }
    for (const key in node) {
      const child = node[key]
      if (Array.isArray(child)) for (const item of child) visit(item, value())
      else if (child && typeof child.type === 'string') visit(child, value())
    }
  }
  visit(program, value())
}

// --- All together --------------------------------------------------------------------------------
/** Throws a CodeSyntaxError when the JavaScript cannot be read. */
export function findFields(code: string, isScript: boolean): Field[] {
  const found: Found[] = []
  const add: Add = (item) => found.push({ label: '', isNamed: false, ...item })
  if (isScript) scanScript(add, code, 0)
  else scanHtml(add, code)

  const fields: Field[] = []
  const shared = new Map<string, Field>()
  let end = 0
  for (const { kind, value, label, isNamed, ...range } of found.sort((a, b) => a.start - b.start)) {
    if (range.start < end) continue // found in two ways
    end = range.end
    const key = `${kind} ${value.toLowerCase()}`
    const known = kind !== 'text' && !isNamed ? shared.get(key) : undefined
    if (known) {
      known.ranges.push(range)
      continue
    }
    const field = { id: `${kind}-${fields.length}`, kind, label, value, ranges: [range] }
    fields.push(field)
    if (!isNamed) shared.set(key, field)
  }
  return fields
}

/** Writes new values into the code. The fields that come back fit the new code. */
export function changeFields(code: string, fields: Field[], values: ReadonlyMap<string, string>) {
  const places = fields
    .flatMap((field) => field.ranges.map((range) => ({ field, range })))
    .sort((a, b) => a.range.start - b.range.start)
  const moved = new Map<Range, Range>()
  let result = ''
  let copied = 0
  for (const { field, range } of places) {
    const old = code.slice(range.start, range.end)
    const value = values.get(field.id)
    let text = old
    if (value !== undefined && value !== field.value) {
      if (field.kind === 'text') text = write(value, range.writing!)
      else text = field.kind === 'color' ? writeColor(old, value) : value
    }
    result += code.slice(copied, range.start)
    moved.set(range, { ...range, start: result.length, end: result.length + text.length })
    result += text
    copied = range.end
  }
  return {
    code: result + code.slice(copied),
    fields: fields.map((field) => ({
      ...field,
      value: values.get(field.id) ?? field.value,
      ranges: field.ranges.map((range) => moved.get(range)!),
    })),
  }
}
