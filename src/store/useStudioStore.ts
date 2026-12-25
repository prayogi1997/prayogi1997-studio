import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { SourceCode } from '../lib/previewDocument'
import type { VideoSettings } from '../lib/video'

export type SourceTab = keyof SourceCode

interface StudioState {
  activeTab: SourceTab
  source: SourceCode
  settings: VideoSettings
  setActiveTab: (tab: SourceTab) => void
  setSource: (tab: SourceTab, code: string) => void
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

export const useStudioStore = create<StudioState>()(
  persist(
    (set) => ({
      activeTab: 'html',
      source: { html: '', css: '', js: '' },
      settings: {
        duration: 10,
        aspectRatio: '16:9',
        resolution: '1080p',
        fps: 60,
        background: 'solid',
        format: 'mp4',
      },
      setActiveTab: (activeTab) => set({ activeTab }),
      setSource: (tab, code) =>
        set((state) => ({ source: { ...state.source, [tab]: code } })),
      updateSettings: (patch) =>
        set((state) => ({ settings: { ...state.settings, ...patch } })),
    }),
    {
      name: 'html-to-video-motion',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ activeTab, source, settings }) => ({ activeTab, source, settings }),
    },
  ),
)
