import { useEffect } from 'react'
import { togglePlay, usePlaybackStore } from '../store/usePlaybackStore'

/** Moves the playhead in real time while playing. Space toggles playback. */
export function usePlaybackClock(duration: number, enabled: boolean) {
  const isRunning = usePlaybackStore((s) => s.isPlaying && s.isReady)

  useEffect(() => {
    if (!isRunning) return
    let last = performance.now()
    let request = requestAnimationFrame(function tick(now) {
      const { time, loop, seek, setPlaying } = usePlaybackStore.getState()
      const next = time + Math.max(0, now - last) / 1000
      last = now
      if (next < duration) {
        seek(next)
      } else if (loop) {
        seek(0)
      } else {
        seek(duration)
        setPlaying(false)
      }
      request = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(request)
  }, [isRunning, duration])

  // A shorter duration must not leave the playhead past the end.
  useEffect(() => {
    const { time, seek } = usePlaybackStore.getState()
    if (time > duration) seek(duration)
  }, [duration])

  useEffect(() => {
    if (!enabled) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.repeat) return
      const target = event.target as HTMLElement
      if (target.closest('button, .monaco-editor, input:not([type="range"])')) return
      event.preventDefault()
      togglePlay(duration)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, duration])
}
