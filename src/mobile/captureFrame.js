// Runs inside the page with the user's code, after previewRuntime.js. The page is isolated, so
// only it can read its own picture. It sends every frame to the app as a bitmap.
;(() => {
  // 4K has two real pixels for every pixel that the code draws for.
  const DENSITY = '__DENSITY__' * 1
  window.__renderDensity = DENSITY

  // A 3D canvas is empty again after it was shown, unless it is asked to keep its picture.
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    const is3d = /webgl/.test(type)
    return getContext.call(this, type, is3d ? { ...options, preserveDrawingBuffer: true } : options)
  }

  const isDrawn = (element) => {
    if (/^(script|style|link|meta|title|template|noscript)$/i.test(element.localName)) return false
    const { width, height } = element.getBoundingClientRect()
    return width > 0 && height > 0
  }

  const toImage = async (svg) => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await image.decode()
    return image
  }

  // --- Pictures and fonts have to be part of the page before it can be captured ---------------
  const files = new Map()
  const embed = (address) => {
    if (/^(data:|#)/.test(address)) return address
    const url = new URL(address, document.baseURI).href
    if (!files.has(url)) {
      files.set(
        url,
        fetch(url)
          .then((response) => (response.ok ? response.blob() : Promise.reject()))
          .then(
            (blob) =>
              new Promise((resolve, reject) => {
                const reader = new FileReader()
                reader.onload = () => resolve(reader.result)
                reader.onerror = reject
                reader.readAsDataURL(blob)
              }),
          )
          .catch(() => {
            throw new Error(`This file could not be loaded for the video: ${address.slice(0, 80)}`)
          }),
      )
    }
    return files.get(url)
  }

  const URLS = /url\(\s*(["']?)(.*?)\1\s*\)/g
  async function embedUrls(css) {
    const found = [...css.matchAll(URLS)]
    if (found.length === 0) return css
    const contents = await Promise.all(found.map(([, , address]) => embed(address)))
    let i = 0
    return css.replace(URLS, () => `url("${contents[i++]}")`)
  }

  let lastCss = ''
  let embeddedCss = ''
  async function readStyles() {
    let css = ''
    for (const sheet of [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]) {
      if (sheet.disabled) continue
      let rules
      try {
        rules = sheet.cssRules
      } catch {
        throw new Error(`This style sheet cannot be read for the video: ${sheet.href}`)
      }
      const text = [...rules].map((rule) => rule.cssText).join('\n')
      css += sheet.media.mediaText ? `@media ${sheet.media.mediaText}{${text}}\n` : text + '\n'
    }
    if (css !== lastCss) {
      // The page is not the outermost element of the picture.
      embeddedCss = await embedUrls(css.replace(/:root\b/g, 'html'))
      lastCss = css
    }
    return embeddedCss
  }

  /** A picture cannot use the fonts of the page around it. */
  let fontRules
  const readFonts = () =>
    (fontRules ??= [...document.styleSheets[0].cssRules]
      .filter((rule) => rule instanceof CSSFontFaceRule)
      .map((rule) => rule.cssText)
      .join(''))

  const toKebab = (name) =>
    name.startsWith('--') ? name : name.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase())

  /** Animated values of this moment, as fixed values. */
  function freezeAnimations(copies) {
    let css = '*,*::before,*::after{animation:none!important;transition:none!important}'
    let count = 0
    for (const { effect } of document.getAnimations()) {
      const copy = effect?.target && copies.get(effect.target)
      if (!copy) continue
      const names = new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame)))
      for (const name of ['offset', 'computedOffset', 'easing', 'composite']) names.delete(name)
      const computed = getComputedStyle(effect.target, effect.pseudoElement)
      let values = ''
      for (const name of names) {
        const property = name === 'cssOffset' ? 'offset' : name === 'cssFloat' ? 'float' : toKebab(name)
        const value = computed.getPropertyValue(property)
        if (value) values += `${property}:${value}!important;`
      }
      if (effect.pseudoElement) {
        copy.setAttribute('data-frozen', ++count)
        css += `[data-frozen="${count}"]${effect.pseudoElement}{${values}}`
      } else {
        copy.setAttribute('style', `${copy.getAttribute('style') ?? ''};${values}`)
      }
    }
    return css
  }

  /** Any page: copied as it looks now into an SVG, which can be drawn as a picture. */
  async function capturePage(width, height) {
    if (document.querySelector('animate,animateTransform,animateMotion,set')) {
      throw new Error('SVG animations with <animate> only work in the app for computers.')
    }
    const styles = await readStyles()
    const root = document.documentElement
    const page = root.cloneNode(true)
    const originals = [root, ...root.querySelectorAll('*')]
    const all = [page, ...page.querySelectorAll('*')]
    const copies = new Map(originals.map((element, i) => [element, all[i]]))
    const frozen = freezeAnimations(copies)

    for (const [element, copy] of copies) {
      if (/^(script|style|link|meta|base|noscript|iframe)$/.test(copy.localName)) copy.remove()
      else if (element instanceof HTMLCanvasElement) {
        const picture = document.createElement('img')
        for (const { name, value } of copy.attributes) picture.setAttribute(name, value)
        const { width, height } = getComputedStyle(element)
        picture.style.width = width
        picture.style.height = height
        picture.src = element.toDataURL()
        copy.replaceWith(picture)
      } else if (element instanceof HTMLImageElement && element.currentSrc) {
        copy.removeAttribute('srcset')
        copy.removeAttribute('loading')
        copy.setAttribute('src', await embed(element.currentSrc))
      } else if (copy.localName === 'image') {
        const address = copy.getAttribute('href') ?? copy.getAttribute('xlink:href')
        if (address) copy.setAttribute('href', await embed(address))
      }
      const inline = copy.getAttribute('style')
      if (inline?.includes('url(')) copy.setAttribute('style', await embedUrls(inline))
    }

    // The background of the body fills the whole page.
    const isEmpty = (style) =>
      style.backgroundImage === 'none' && /^rgba\(.*, 0\)$|^transparent$/.test(style.backgroundColor)
    let background = ''
    const bodyStyle = getComputedStyle(document.body)
    if (isEmpty(getComputedStyle(root)) && !isEmpty(bodyStyle)) {
      background = await embedUrls(`background:${bodyStyle.background};`)
      const body = copies.get(document.body)
      body.setAttribute('style', `${body.getAttribute('style') ?? ''};background:none!important`)
    }
    const size = `display:block;position:relative;width:${width}px;height:${height}px;overflow:hidden;`
    page.setAttribute('style', `${page.getAttribute('style') ?? ''};${size}${background}`)
    const style = document.createElement('style')
    style.textContent = styles + frozen
    page.prepend(style)

    return toImage(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
        `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(page)}</foreignObject></svg>`,
    )
  }

  async function capture(width, height) {
    const shown = [...document.body.children].filter(isDrawn)
    const only = shown.length === 1 ? shown[0] : null
    const { left, top, width: w, height: h } = only?.getBoundingClientRect() ?? {}
    // Screens with fractional pixels shift sizes slightly.
    const isAt = (value, expected) => Math.abs(value - expected) < 1
    const isWhole = only && isAt(left, 0) && isAt(top, 0) && isAt(w, width) && isAt(h, height)
    // The runtime adds one sheet with the basics. More than that can change the drawing.
    const isPlain = isWhole && document.styleSheets.length === 1

    if (isPlain && only.localName === 'canvas') return createImageBitmap(only)

    let image
    if (isPlain && only.localName === 'svg' && !document.getAnimations().length &&
      !only.querySelector('image,foreignObject,animate,animateTransform,animateMotion,set')) {
      const copy = only.cloneNode(true)
      copy.setAttribute('width', width)
      copy.setAttribute('height', height)
      if (copy.querySelector('text') && readFonts()) {
        const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
        style.textContent = readFonts()
        copy.prepend(style)
      }
      image = await toImage(new XMLSerializer().serializeToString(copy))
    } else image = await capturePage(width, height)

    const picture = new OffscreenCanvas(width * DENSITY, height * DENSITY)
    picture.getContext('2d').drawImage(image, 0, 0, picture.width, picture.height)
    return picture.transferToImageBitmap()
  }

  addEventListener('message', async (event) => {
    if (event.source !== parent || event.data?.type !== 'capture') return
    try {
      const bitmap = await capture(innerWidth, innerHeight)
      parent.postMessage({ source: 'capture', bitmap }, '*', [bitmap])
    } catch (error) {
      parent.postMessage({ source: 'capture', error: String(error?.message ?? error) }, '*')
    }
  })
})()
