import runtime from './previewRuntime.js?raw'

export type SourceCode = Record<'html' | 'css' | 'js', string>

// A video frame has no margins or scrollbars. User styles come later and win.
const BASE_STYLE = 'html,body{margin:0}html{overflow:hidden}'

/** A draw(svg, ...) script pasted in the HTML tab is still a script. */
function isDrawScript(html: string) {
  return !html.trimStart().startsWith('<') && /^\s*function\s+draw\s*\(/m.test(html)
}

/** Combine the three sources into one page. HTML may be a fragment or a full document. */
export function buildPreviewDocument({ html, css, js }: SourceCode) {
  const scripts = isDrawScript(html) ? [html, js] : [js]
  const doc = new DOMParser().parseFromString(isDrawScript(html) ? '' : html, 'text/html')

  const add = (parent: Element, tag: 'style' | 'script', code: string, first = false) => {
    const element = doc.createElement(tag)
    // A literal closing tag inside the code would end the element early.
    element.textContent = code.replace(/<\/(style|script)/gi, '<\\/$1')
    if (first) parent.prepend(element)
    else parent.append(element)
  }

  add(doc.head, 'style', BASE_STYLE, true)
  add(doc.head, 'script', runtime, true)
  if (css.trim()) add(doc.head, 'style', css)
  for (const script of scripts) if (script.trim()) add(doc.body, 'script', script)

  return `<!doctype html>\n${doc.documentElement.outerHTML}`
}
