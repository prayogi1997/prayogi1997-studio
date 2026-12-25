import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { escapeClosingTags, isDrawScript } from '../lib/previewDocument'
import { applySettings, type VideoSettings } from '../lib/video'

interface StudioState {
  /** An HTML page, or a bare draw(svg, ...) script. */
  code: string
  settings: VideoSettings
  /** What the editor held before a template or saved video replaced it. */
  replaced: Pick<StudioState, 'code' | 'settings'> | null
  setCode: (code: string) => void
  openProject: (code: string, settings: Partial<VideoSettings>) => void
  undoOpen: () => void
  dismissReplaced: () => void
  updateSettings: (patch: Partial<VideoSettings>) => void
}

/** True when the browser refused to store the latest change, e.g. storage is full. */
export const useSaveFailed = create<boolean>()(() => false)

const safeStorage = {
  getItem: (name: string) => localStorage.getItem(name),
  setItem: (name: string, value: string) => {
    try {
      localStorage.setItem(name, value)
      useSaveFailed.setState(false, true)
    } catch {
      useSaveFailed.setState(true, true)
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
      settings: {
        duration: 10,
        aspectRatio: '16:9',
        resolution: '1080p',
        fps: 60,
        background: 'solid',
        format: 'mp4',
      },
      replaced: null,
      setCode: (code) => set({ code }),
      openProject: (code, patch) =>
        set((state) => ({
          code,
          settings: applySettings(state.settings, patch),
          replaced:
            state.code.trim() && state.code !== code
              ? { code: state.code, settings: state.settings }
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
      partialize: ({ code, settings }) => ({ code, settings }),
      merge: (saved, current) => {
        const { code = '', settings = {} } = (saved ?? {}) as Partial<StudioState>
        return { ...current, code, settings: applySettings(current.settings, settings) }
      },
      migrate: (saved, version) => {
        if (version >= 2) return saved as StudioState
        const { source, settings } = saved as SavedV1
        return { code: mergeSources(source), settings } as StudioState
      },
    },
  ),
)
