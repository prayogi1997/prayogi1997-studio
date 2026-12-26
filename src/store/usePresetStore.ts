import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { readSettings, type VideoSettings } from '../lib/video'

export interface Preset {
  id: string
  name: string
  settings: Partial<VideoSettings>
}

const shape = { resolution: '1080p', fps: 30, grain: 0, maxSize: 0 } as const

/** None of them changes the duration, which belongs to the animation. */
export const PRESETS: Preset[] = [
  {
    id: 'adobe-4k',
    name: 'Adobe Stock 4K',
    settings: { ...shape, resolution: '4k', aspectRatio: '16:9', background: 'solid', format: 'mov' },
  },
  {
    id: 'shutterstock-alpha',
    name: 'Shutterstock Alpha',
    settings: { ...shape, aspectRatio: '16:9', background: 'transparent', format: 'mov' },
  },
  {
    id: 'reels',
    name: 'Reels 9:16',
    settings: { ...shape, aspectRatio: '9:16', background: 'solid', format: 'mp4' },
  },
]

interface PresetState {
  own: Preset[]
  /** Replaces an own preset with the same name. */
  add: (name: string, settings: VideoSettings) => void
  remove: (id: string) => void
}

export const usePresetStore = create<PresetState>()(
  persist(
    (set) => ({
      own: [],
      add: (name, { duration: _, ...settings }) =>
        set(({ own }) => ({
          own: [
            ...own.filter((preset) => preset.name.toLowerCase() !== name.toLowerCase()),
            { id: crypto.randomUUID(), name, settings },
          ],
        })),
      remove: (id) => set(({ own }) => ({ own: own.filter((preset) => preset.id !== id) })),
    }),
    {
      name: 'export-presets',
      merge: (saved, current) => ({
        ...current,
        own: ((saved as PresetState | undefined)?.own ?? []).map((preset) => ({
          ...preset,
          settings: readSettings(preset.settings),
        })),
      }),
    },
  ),
)

export const isPresetActive = (preset: Preset, settings: VideoSettings) =>
  Object.entries(preset.settings).every(
    ([key, value]) => settings[key as keyof VideoSettings] === value,
  )
