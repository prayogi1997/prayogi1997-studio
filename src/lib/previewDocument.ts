export type SourceCode = Record<'html' | 'css' | 'js', string>

export const PREVIEW_ERROR = 'preview-error'

// Runs before any user code, so errors from every script are reported.
const ERROR_REPORTER = `
addEventListener('error', (e) => {
  if (e.message) parent.postMessage({ type: '${PREVIEW_ERROR}', message: e.message }, '*')
})
addEventListener('unhandledrejection', (e) => {
  parent.postMessage({ type: '${PREVIEW_ERROR}', message: String(e.reason) }, '*')
})`

// A video frame has no margins or scrollbars. User styles come later and win.
const BASE_STYLE = 'html,body{margin:0}html{overflow:hidden}'

/** Combine the three sources into one page. HTML may be a fragment or a full document. */
export function buildPreviewDocument({ html, css, js }: SourceCode) {
  const doc = new DOMParser().parseFromString(html, 'text/html')

  const add = (parent: Element, tag: 'style' | 'script', code: string, first = false) => {
    const element = doc.createElement(tag)
    // A literal closing tag inside the code would end the element early.
    element.textContent = code.replace(/<\/(style|script)/gi, '<\\/$1')
    if (first) parent.prepend(element)
    else parent.append(element)
  }

  add(doc.head, 'style', BASE_STYLE, true)
  add(doc.head, 'script', ERROR_REPORTER, true)
  if (css.trim()) add(doc.head, 'style', css)
  if (js.trim()) add(doc.body, 'script', js)

  return `<!doctype html>\n${doc.documentElement.outerHTML}`
}
