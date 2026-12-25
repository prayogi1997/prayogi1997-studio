import { create } from 'zustand'
import type { VideoSettings } from '../lib/video'

export type SourceTab = 'html' | 'css' | 'js'

interface StudioState {
  activeTab: SourceTab
  source: Record<SourceTab, string>
  settings: VideoSettings
  setActiveTab: (tab: SourceTab) => void
  setSource: (tab: SourceTab, code: string) => void
  updateSettings: (patch: Partial<VideoSettings>) => void
}

export const useStudioStore = create<StudioState>()((set) => ({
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
}))
