import { getFontStyle } from './fonts'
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
  doc.head.prepend(style, create('script', runtime))
  if (isScript) doc.body.append(create('script', code))

  return `<!doctype html>\n${doc.documentElement.outerHTML}`
}
