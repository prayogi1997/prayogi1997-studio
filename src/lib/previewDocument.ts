import { getFontStyle } from './fonts'
import { readSpeed } from './speed'
import runtime from './previewRuntime.js?raw'

// A video frame has no margins or scrollbars. User styles come later and win.
const BASE_STYLE = 'html,body{margin:0}html{overflow:hidden}'

/** True for a bare draw(svg, ...) or draw(ctx, ...) script, as opposed to an HTML page. */
export function isDrawScript(code: string) {
  return (
    !code.trimStart().startsWith('<') &&
    /^\s*(function\s+draw\s*\(|(const|let|var)\s+draw\s*=)/m.test(code)
  )
}

/** A literal closing tag inside the code would end its element early. */
export function escapeClosingTags(code: string) {
  return code.replace(/<\/(style|script)/gi, '<\\/$1')
}

const countLines = (text: string) => text.split('\n').length

/** The line of the code that became this line of its preview document. */
export function findCodeLine(code: string, html: string, line: number) {
  const source = code.replace(/\r\n?/g, '\n')
  const isScript = isDrawScript(source)
  const scripts = isScript
    ? [source]
    : [...new DOMParser().parseFromString(source, 'text/html').scripts].map((s) => s.text)
  let from = 0
  let shownFrom = html.indexOf('</script>') // after previewRuntime.js
  for (const text of scripts) {
    if (!text.trim()) continue
    const shown = isScript ? escapeClosingTags(text) : text
    const start = source.indexOf(text, from)
    const shownStart = html.indexOf(shown, shownFrom)
    if (start < 0 || shownStart < 0) continue
    const offset = line - countLines(html.slice(0, shownStart))
    if (offset >= 0 && offset < countLines(shown)) {
      return countLines(source.slice(0, start)) + offset
    }
    from = start + text.length
    shownFrom = shownStart + shown.length
  }
}

/** Turn the user's code into a page. HTML may be a fragment or a full document. */
export function buildPreviewDocument(code: string) {
  const isScript = isDrawScript(code)
  const doc = new DOMParser().parseFromString(isScript ? '' : code, 'text/html')

  const create = (tag: 'style' | 'script', content: string) => {
    const element = doc.createElement(tag)
    element.textContent = escapeClosingTags(content)
    return element
  }

  // One style sheet, before the runtime, which waits for these fonts.
  const { css, families } = getFontStyle(code)
  const style = create('style', BASE_STYLE + css)
  style.dataset.fonts = families.join()
  const speed = readSpeed(code)
  if (speed) Object.assign(style.dataset, { speed: speed.speed, length: speed.length })
  doc.head.prepend(style, create('script', runtime))
  if (isScript) doc.body.append(create('script', code))

  return `<!doctype html>\n${doc.documentElement.outerHTML}`
}
