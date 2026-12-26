// Earlier versions of the code, so work can be brought back after a mistake or a crash.
import { indexedStore } from '../lib/indexedStore'
import type { VideoSettings } from '../lib/video'
import { NEWEST_IN_HISTORY, useSaveFailed, useStudioStore } from './useStudioStore'

export interface Version {
  id: string
  code: string
  settings: VideoSettings
  name: string
  startedAt: number
  savedAt: number
}

type Work = Pick<Version, 'code' | 'settings' | 'name'>

const store = indexedStore<Version>('html-to-video-motion-history', 'versions')
/** Typing goes on in the same version for this long. */
const VERSION_MS = 2 * 60_000
const TYPING_PAUSE_MS = 1500
const MAX_VERSIONS = 30
const MAX_CHARACTERS = 60_000_000

export const listVersions = async () => (await store.list()).sort((a, b) => b.savedAt - a.savedAt)

let current: Version | null = null
let saving: Promise<unknown> = Promise.resolve()

function keep({ code, settings, name }: Work) {
  if (!code.trim() || (current?.code === code && current.name === name)) return saving
  const now = Date.now()
  if (!current || now - current.startedAt > VERSION_MS) {
    current = { id: crypto.randomUUID(), code, settings, name, startedAt: now, savedAt: now }
  } else {
    current = { ...current, code, settings, name, savedAt: now }
  }
  const version = current
  saving = saving.then(async () => {
    try {
      await store.put(version)
      let characters = 0
      for (const [i, { id, code }] of (await listVersions()).entries()) {
        characters += code.length
        if (i >= MAX_VERSIONS || (i > 0 && characters > MAX_CHARACTERS)) await store.remove(id)
      }
      useSaveFailed.setState(false, true)
    } catch {
      useSaveFailed.setState(true, true)
    }
  })
  return saving
}

/** True when little of the old code is left, as after Clear or opening a template. */
function isReplaced(before: string, after: string) {
  const shorter = Math.min(before.length, after.length)
  let start = 0
  while (start < shorter && before[start] === after[start]) start++
  let end = 0
  while (end < shorter - start && before.at(-1 - end) === after.at(-1 - end)) end++
  return start + end < before.length / 2
}

let timer: ReturnType<typeof setTimeout> | undefined

/** Brings back code that was too large for localStorage, then keeps versions from now on. */
export async function startHistory() {
  if (localStorage.getItem(NEWEST_IN_HISTORY)) {
    const [newest] = await listVersions().catch(() => [])
    if (newest) useStudioStore.getState().openProject(newest.code, newest.settings, newest.name)
  }
  useStudioStore.subscribe((now, before) => {
    if (now.code === before.code && now.name === before.name) return
    clearTimeout(timer)
    if (before.code.trim() && isReplaced(before.code, now.code)) {
      void keep(before)
      current = null
    }
    timer = setTimeout(() => void keep(useStudioStore.getState()), TYPING_PAUSE_MS)
  })
  const keepNow = () => document.hidden && void keep(useStudioStore.getState())
  document.addEventListener('visibilitychange', keepNow)
}
