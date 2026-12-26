// Runs inside the preview page before any user code (imported as text, see previewDocument.ts).
// It replaces the page's clock, so the app decides which frame is on screen.
;(() => {
  const nativeRAF = window.requestAnimationFrame.bind(window)
  const nativeSetTimeout = window.setTimeout.bind(window)
  const nativeClearTimeout = window.clearTimeout.bind(window)
  const NativeDate = Date
  // The renderer uses several pages at once and gives them all the same date.
  const loadedAt = window.__renderEpoch ?? NativeDate.now()

  // Set by previewDocument.ts when the animation has another speed than it was made with.
  const { speed: speedText, length: lengthText } =
    document.querySelector('style[data-fonts]')?.dataset ?? {}
  const speed = Number(speedText) || 1
  const madeFor = Number(lengthText) // seconds

  let now = 0 // virtual milliseconds since the start of the video
  let frame = -1 // last frame shown
  let target = null // latest { frame, fps, total } requested by the app
  let ready = false
  let busy = false
  let restarting = false
  // Pages that schedule their own work carry state, so they can only move forward.
  let stateful = false

  const send = (type, message, lines) =>
    parent.postMessage({ source: 'preview', type, message, lines }, '*')

  let lastError
  /** Lines of this page, from where the error happened outwards. The app finds the user's line. */
  const readLines = (error, line) => {
    const stack = [...String(error?.stack ?? '').matchAll(/:(\d+):\d+\)?$/gm)].map(([, n]) => +n)
    return line ? [...stack, line] : stack
  }
  const sendError = (message, lines) => {
    if (message && message !== lastError) send('error', (lastError = message), lines)
  }
  addEventListener('error', (e) => sendError(e.message, readLines(e.error, e.lineno)))
  addEventListener('unhandledrejection', (e) => sendError(String(e.reason), readLines(e.reason)))

  const call = (callback, ...args) => {
    try {
      callback(...args)
    } catch (error) {
      reportError(error)
    }
  }

  // --- Clock ---------------------------------------------------------------
  performance.now = () => now
  window.Date = new Proxy(NativeDate, {
    construct: (Target, args) =>
      args.length ? new Target(...args) : new Target(loadedAt + now),
    apply: () => new NativeDate(loadedAt + now).toString(),
    get: (Target, key) => (key === 'now' ? () => loadedAt + now : Target[key]),
  })

  // Same "random" numbers on every run, so a replay matches the first play.
  let seed = 0x9e3779b9
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  let nextId = 1e9 // far from native timer ids
  let frameCallbacks = new Map()
  const timers = new Map()

  window.requestAnimationFrame = (callback) => {
    stateful = true
    frameCallbacks.set(++nextId, callback)
    return nextId
  }
  window.cancelAnimationFrame = (id) => frameCallbacks.delete(id)

  const addTimer = (callback, delay, args, repeat) => {
    stateful = true
    const run = typeof callback === 'function' ? callback : () => (0, eval)(callback)
    timers.set(++nextId, { run, args, at: now + delay, every: repeat ? delay : 0 })
    return nextId
  }
  // Zero-delay timeouts mean "right after this", not "later in the video".
  window.setTimeout = (callback, delay, ...args) =>
    delay > 0 ? addTimer(callback, +delay, args, false) : nativeSetTimeout(callback, 0, ...args)
  window.setInterval = (callback, delay, ...args) =>
    addTimer(callback, Math.max(1, +delay || 0), args, true)
  window.clearTimeout = window.clearInterval = (id) => {
    if (!timers.delete(id)) nativeClearTimeout(id)
  }

  const channel = new MessageChannel()
  let resume
  channel.port1.onmessage = () => resume()
  /** Let pending promises run before the clock moves again. */
  const settle = () =>
    new Promise((resolve) => {
      resume = resolve
      channel.port2.postMessage(0)
    })

  /**
   * Browsers do not paint a tab in the background, so waiting for the next picture on the screen
   * would stop a video that is made in this page (see captureFrame.js).
   */
  const nextTurn = (callback) => {
    if (window.__renderDensity) settleLater(callback)
    else nativeRAF(callback)
  }
  const turns = new MessageChannel()
  const waiting = []
  turns.port1.onmessage = () => waiting.shift()()
  const settleLater = (callback) => {
    waiting.push(callback)
    turns.port2.postMessage(0)
  }

  async function runTimers(until) {
    for (;;) {
      let id
      let due
      for (const [key, timer] of timers) {
        if (timer.at <= until && (!due || timer.at < due.at)) [id, due] = [key, timer]
      }
      if (!due) return
      now = Math.max(now, due.at)
      if (due.every) due.at += due.every
      else timers.delete(id)
      call(due.run, ...due.args)
      await settle()
    }
  }

  // --- CSS, Web Animations and SVG animations ------------------------------
  const animations = new Map() // animation -> virtual start time

  function syncAnimations() {
    for (const animation of document.getAnimations()) {
      if (animations.has(animation) || animation.playState === 'paused') continue
      if (animation.timeline === document.timeline) animations.set(animation, now)
    }
    for (const [animation, start] of animations) {
      if (animation.playState === 'idle' || !animation.effect) {
        animations.delete(animation)
        continue
      }
      const time = Math.max(0, now - start) * Math.abs(animation.playbackRate || 1)
      if (time >= animation.effect.getComputedTiming().endTime) {
        if (animation.playState !== 'finished') call(() => animation.finish())
      } else {
        animation.pause()
        animation.currentTime = time
      }
    }
    if (document.querySelector('animate,animateTransform,animateMotion,set')) {
      for (const svg of document.querySelectorAll('svg')) {
        if (svg.ownerSVGElement) continue
        svg.pauseAnimations()
        svg.setCurrentTime(now / 1000)
      }
    }
  }

  // --- What draw() gets ------------------------------------------------------
  const drawnFrame = () => (speed === 1 ? frame : Math.round(frame * speed))
  const drawnTime = () => (frame / target.fps) * speed
  /** At another speed the last picture stays when the animation is over before the video. */
  function drawnProgress() {
    if (speed === 1) return frame / target.total
    const length = madeFor || target.total / target.fps
    return Math.min(drawnTime() / length, 1 - 1 / (length * target.fps))
  }

  // --- draw(ctx, time, width, height) ---------------------------------------
  /** Names of a function's parameters, without default values and comments. */
  function parameterNames(fn) {
    const source = String(fn).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    const list = source.match(/^[^(]*\(([^)]*)\)/)?.[1] ?? ''
    return list.split(',').map((name) => name.split('=')[0].trim())
  }

  function createCanvasDraw(fn, second) {
    const width = innerWidth
    const height = innerHeight
    // 4K renders have two real pixels per CSS pixel. The code should not notice that.
    const density = window.__renderDensity ? window.__renderDensity : window.__renderEpoch ? Math.max(1, devicePixelRatio) : 1
    const canvas = document.createElement('canvas')
    canvas.width = width * density
    canvas.height = height * density
    canvas.style.cssText = `display:block;width:${width}px;height:${height}px`
    document.body.append(canvas)
    const ctx = canvas.getContext('2d')
    const clear = () => {
      ctx.reset()
      if (density !== 1) ctx.scale(density, density)
    }
    if (density !== 1) hideDensity(ctx, density, { width, height }, clear)

    return () => {
      clear()
      if (/^(w|width|cw)$/i.test(second)) fn(ctx, width, height, drawnFrame(), drawnProgress())
      else fn(ctx, drawnTime(), width, height, {})
    }
  }

  /** Sizes that canvas measures in real pixels behave as if they were CSS pixels. */
  function hideDensity(ctx, density, size, clear) {
    const native = CanvasRenderingContext2D.prototype
    const base = new DOMMatrix().scale(density)
    ctx.setTransform = (...args) => {
      native.setTransform.apply(ctx, args)
      native.setTransform.call(ctx, base.multiply(native.getTransform.call(ctx)))
    }
    ctx.resetTransform = () => native.setTransform.call(ctx, base)
    ctx.getTransform = () => base.inverse().multiply(native.getTransform.call(ctx))
    for (const name of ['shadowBlur', 'shadowOffsetX', 'shadowOffsetY']) {
      const { get, set } = Object.getOwnPropertyDescriptor(native, name)
      Object.defineProperty(ctx, name, {
        get: () => get.call(ctx) / density,
        set: (value) => set.call(ctx, value * density),
      })
    }
    const filter = Object.getOwnPropertyDescriptor(native, 'filter')
    const scalePixels = (value, factor) =>
      String(value).replace(/([\d.]+)px/g, (_, number) => `${number * factor}px`)
    Object.defineProperty(ctx, 'filter', {
      get: () => scalePixels(filter.get.call(ctx), 1 / density),
      set: (value) => filter.set.call(ctx, scalePixels(value, density)),
    })
    for (const name of ['width', 'height']) {
      // Setting a canvas size, even to the same value, is a common way to clear it.
      Object.defineProperty(ctx.canvas, name, { get: () => size[name], set: clear })
    }
  }

  // --- draw(svg, width, height, frame, progress) ----------------------------
  let drawFrame = null

  function findDraw() {
    let fn
    try {
      fn = draw // a global function or const from the user's script
    } catch {
      return
    }
    if (typeof fn !== 'function') return
    const [first, second] = parameterNames(fn)
    if (/^(ctx|context|canvas|c|g)$/i.test(first) || /^(t|time|sec|seconds|elapsed)$/i.test(second)) {
      // A page with its own canvas or its own loop calls draw() itself.
      if (second && !stateful && !document.querySelector('canvas')) {
        drawFrame = createCanvasDraw(fn, second)
      }
      return
    }
    // Other helpers are often called draw() too, but take fewer values.
    if (fn.length < 4) return
    let svg = document.querySelector('svg')
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('width', innerWidth)
      svg.setAttribute('height', innerHeight)
      svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`)
      svg.style.display = 'block'
      document.body.append(svg)
    }
    drawFrame = () => fn(svg, innerWidth, innerHeight, drawnFrame(), drawnProgress())
  }

  // --- Moving to a frame ----------------------------------------------------
  async function step(nextFrame) {
    frame = nextFrame
    const time = (frame * 1000 * speed) / target.fps
    await runTimers(time)
    now = time
    const callbacks = frameCallbacks
    frameCallbacks = new Map()
    for (const callback of callbacks.values()) call(callback, now)
    if (stateful) await settle()
    syncAnimations()
    if (drawFrame) call(drawFrame)
  }

  async function update() {
    if (busy || !ready || !target || restarting) return
    busy = true
    const startedAt = NativeDate.now()
    if (target.frame < frame && stateful) {
      restarting = true
      send('restart')
    } else if (stateful) {
      while (frame < target.frame && NativeDate.now() - startedAt < 12) await step(frame + 1)
    } else {
      await step(target.frame)
    }
    busy = false
    if (restarting) return
    if (frame === target.frame) send('shown', frame)
    else nextTurn(update)
  }

  let queued = false
  addEventListener('message', (event) => {
    if (event.source !== parent || event.data?.type !== 'seek') return
    event.stopImmediatePropagation()
    if (frame >= 0 && target.fps !== event.data.fps) {
      frame = Math.ceil((now * event.data.fps) / (1000 * speed) - 0.001)
    }
    target = event.data
    if (queued) return
    queued = true
    nextTurn(() => {
      queued = false
      update()
    })
  })

  // --- Start ----------------------------------------------------------------
  addEventListener('DOMContentLoaded', syncAnimations)
  // Browsers load a font when text first uses it, which is too late for a canvas.
  const ownFonts = document.querySelector('style[data-fonts]')?.dataset.fonts.split(',') ?? []
  const fontsLoaded = Promise.allSettled(
    [...document.fonts]
      .filter((font) => ownFonts.includes(font.family.replace(/["']/g, '')))
      .map((font) => font.load()),
  )
  const loaded = new Promise((resolve) => {
    addEventListener('load', () =>
      fontsLoaded.then(() => document.fonts.ready).then(resolve),
    )
    nativeSetTimeout(resolve, 5000) // do not wait forever for a slow file
  })
  /** CSS animations only exist once the browser has laid out the page. */
  const painted = () =>
    new Promise((resolve) => {
      nativeRAF(() => nativeRAF(resolve))
      nativeSetTimeout(resolve, 1000) // hidden pages do not paint
    })
  loaded.then(painted).then(() => {
    findDraw()
    syncAnimations() // everything on the page by now starts at zero
    ready = true
    send('ready')
  })
})()
