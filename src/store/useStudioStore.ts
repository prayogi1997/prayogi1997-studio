import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { escapeClosingTags, isDrawScript } from '../lib/previewDocument'
import { applySettings, DEFAULT_SETTINGS, type VideoSettings } from '../lib/video'

interface StudioState {
  /** An HTML page, or a bare draw(svg, ...) script. */
  code: string
  settings: VideoSettings
  /** File name of the video. Empty while the automatic name is used. */
  name: string
  /** What the editor held before a template or saved video replaced it. */
  replaced: Pick<StudioState, 'code' | 'settings' | 'name'> | null
  setCode: (code: string) => void
  setName: (name: string) => void
  openProject: (code: string, settings: Partial<VideoSettings>, name?: string) => void
  undoOpen: () => void
  dismissReplaced: () => void
  updateSettings: (patch: Partial<VideoSettings>) => void
}

export const MAX_NAME = 60

/** The title of the page, if the code has one. */
export function automaticName(code: string) {
  const title = code.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
  return title?.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || undefined
}

export function getVideoName() {
  const { name, code } = useStudioStore.getState()
  return name.trim() || automaticName(code)
}

/** True when the browser refused to store the latest change, e.g. storage is full. */
export const useSaveFailed = create<boolean>()(() => false)

/** Set while the code is too large for localStorage. Then only the history has the latest. */
export const NEWEST_IN_HISTORY = 'newest-in-history'

const safeStorage = {
  getItem: (name: string) => localStorage.getItem(name),
  setItem: (name: string, value: string) => {
    try {
      localStorage.setItem(name, value)
      localStorage.removeItem(NEWEST_IN_HISTORY)
    } catch {
      try {
        localStorage.setItem(NEWEST_IN_HISTORY, 'yes')
      } catch {
        useSaveFailed.setState(true, true)
      }
    }
  },
  removeItem: (name: string) => localStorage.removeItem(name),
}

/** Version 1 kept HTML, CSS and JavaScript in separate tabs. */
interface SavedV1 {
  source: Record<'html' | 'css' | 'js', string>
  settings: VideoSettings
}

function mergeSources({ html, css, js }: SavedV1['source']) {
  const filled = [html, css, js].filter((code) => code.trim())
  if (filled.length === 0) return ''
  if (filled.length === 1 && (filled[0] === html || isDrawScript(filled[0]))) return filled[0]

  const script = (code: string) => `<script>\n${escapeClosingTags(code)}\n</script>`
  return [
    css.trim() && `<style>\n${escapeClosingTags(css)}\n</style>`,
    isDrawScript(html) ? script(html) : html,
    js.trim() && script(js),
  ]
    .filter(Boolean)
    .join('\n\n')
}

export const useStudioStore = create<StudioState>()(
  persist(
    (set) => ({
      code: '',
      settings: DEFAULT_SETTINGS,
      name: '',
      replaced: null,
      setCode: (code) => set({ code }),
      setName: (name) => set({ name }),
      openProject: (code, patch, name = '') =>
        set((state) => ({
          code,
          name,
          settings: applySettings(state.settings, patch),
          replaced:
            state.code.trim() && state.code !== code
              ? { code: state.code, settings: state.settings, name: state.name }
              : null,
        })),
      undoOpen: () => set(({ replaced }) => ({ ...replaced, replaced: null })),
      dismissReplaced: () => set({ replaced: null }),
      updateSettings: (patch) =>
        set((state) => ({ settings: applySettings(state.settings, patch) })),
    }),
    {
      name: 'html-to-video-motion',
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ code, settings, name }) => ({ code, settings, name }),
      merge: (saved, current) => {
        const { code = '', settings = {}, name = '' } = (saved ?? {}) as Partial<StudioState>
        return { ...current, code, name, settings: applySettings(current.settings, settings) }
      },
      migrate: (saved, version) => {
        if (version >= 2) return saved as StudioState
        const { source, settings } = saved as SavedV1
        return { code: mergeSources(source), settings } as StudioState
      },
    },
  ),
)
