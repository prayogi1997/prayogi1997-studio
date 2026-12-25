// Runs inside the preview page before any user code (imported as text, see previewDocument.ts).
// It replaces the page's clock, so the app decides which frame is on screen.
;(() => {
  const nativeRAF = window.requestAnimationFrame.bind(window)
  const nativeSetTimeout = window.setTimeout.bind(window)
  const nativeClearTimeout = window.clearTimeout.bind(window)
  const NativeDate = Date
  // The renderer uses several pages at once and gives them all the same date.
  const loadedAt = window.__renderEpoch ?? NativeDate.now()

  let now = 0 // virtual milliseconds since the start of the video
  let frame = -1 // last frame shown
  let target = null // latest { frame, fps, total } requested by the app
  let ready = false
  let busy = false
  let restarting = false
  // Pages that schedule their own work carry state, so they can only move forward.
  let stateful = false

  const send = (type, message) => parent.postMessage({ source: 'preview', type, message }, '*')

  let lastError
  const sendError = (message) => {
    if (message && message !== lastError) send('error', (lastError = message))
  }
  addEventListener('error', (e) => sendError(e.message))
  addEventListener('unhandledrejection', (e) => sendError(String(e.reason)))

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

  // --- draw(svg, width, height, frame, progress) ----------------------------
  let drawFrame = null

  function findDraw() {
    let fn
    try {
      fn = draw // a global function or const from the user's script
    } catch {
      return
    }
    // Canvas loops are often called draw() too, but take at most a timestamp.
    if (typeof fn !== 'function' || fn.length < 4) return
    let svg = document.querySelector('svg')
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('width', innerWidth)
      svg.setAttribute('height', innerHeight)
      svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`)
      svg.style.display = 'block'
      document.body.append(svg)
    }
    drawFrame = () => fn(svg, innerWidth, innerHeight, frame, frame / target.total)
  }

  // --- Moving to a frame ----------------------------------------------------
  async function step(nextFrame) {
    frame = nextFrame
    const time = (frame * 1000) / target.fps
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
    else nativeRAF(update)
  }

  let queued = false
  addEventListener('message', (event) => {
    if (event.source !== parent || event.data?.type !== 'seek') return
    event.stopImmediatePropagation()
    if (frame >= 0 && target.fps !== event.data.fps) {
      frame = Math.ceil((now * event.data.fps) / 1000 - 0.001)
    }
    target = event.data
    if (queued) return
    queued = true
    nativeRAF(() => {
      queued = false
      update()
    })
  })

  // --- Start ----------------------------------------------------------------
  addEventListener('DOMContentLoaded', syncAnimations)
  const loaded = new Promise((resolve) => {
    addEventListener('load', () => document.fonts.ready.then(resolve))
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
