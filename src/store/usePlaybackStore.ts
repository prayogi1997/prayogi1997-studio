import { create } from 'zustand'

interface PlaybackState {
  /** Seconds from the start of the video. */
  time: number
  isPlaying: boolean
  loop: boolean
  /** False while the preview page loads. The clock waits for it. */
  isReady: boolean
  seek: (time: number) => void
  setPlaying: (isPlaying: boolean) => void
  setReady: (isReady: boolean) => void
  toggleLoop: () => void
}

export const usePlaybackStore = create<PlaybackState>()((set) => ({
  time: 0,
  isPlaying: false,
  loop: false,
  isReady: false,
  seek: (time) => set({ time }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  setReady: (isReady) => set({ isReady }),
  toggleLoop: () => set((state) => ({ loop: !state.loop })),
}))

export function togglePlay(duration: number) {
  const { isPlaying, time, seek, setPlaying } = usePlaybackStore.getState()
  if (!isPlaying && time >= duration) seek(0)
  setPlaying(!isPlaying)
}
