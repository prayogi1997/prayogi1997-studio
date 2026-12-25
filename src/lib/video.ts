export const DURATIONS = [5, 10, 15, 30, 60] as const

export type Duration = (typeof DURATIONS)[number]
export type AspectRatio = '16:9' | '9:16'
export type Resolution = '1080p' | '4k'
export type FrameRate = 30 | 60
export type Background = 'solid' | 'transparent'
export type VideoFormat = 'webm' | 'mp4'

export interface VideoSettings {
  duration: Duration
  aspectRatio: AspectRatio
  resolution: Resolution
  fps: FrameRate
  background: Background
  format: VideoFormat
}

/** Output size in pixels for the chosen resolution and orientation. */
export function getDimensions(resolution: Resolution, aspectRatio: AspectRatio) {
  const [long, short] = resolution === '4k' ? [3840, 2160] : [1920, 1080]
  return aspectRatio === '16:9'
    ? { width: long, height: short }
    : { width: short, height: long }
}

export function formatTime(seconds: number) {
  const whole = Math.floor(seconds)
  const mm = String(Math.floor(whole / 60)).padStart(2, '0')
  const ss = String(whole % 60).padStart(2, '0')
  return `${mm}:${ss}`
}
