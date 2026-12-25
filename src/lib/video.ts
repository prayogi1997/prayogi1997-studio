/** Durations are whole seconds. */
export const DURATION_PRESETS = [5, 10, 15, 30, 60] as const
export const MIN_DURATION = 1
export const MAX_DURATION = 300

export type AspectRatio = '16:9' | '9:16'
export type Resolution = '1080p' | '4k'
export type FrameRate = 30 | 60
export type Background = 'solid' | 'transparent'
export type VideoFormat = 'mp4' | 'mov'

export interface VideoSettings {
  duration: number
  aspectRatio: AspectRatio
  resolution: Resolution
  fps: FrameRate
  background: Background
  format: VideoFormat
}

/** MP4 has no transparency, so a transparent video is always MOV. */
export function applySettings(
  settings: VideoSettings,
  patch: Partial<VideoSettings>,
): VideoSettings {
  const next = { ...settings, ...patch }
  // Settings saved before MOV replaced WebM.
  if ((next.format as string) === 'webm') next.format = 'mov'
  if (next.background === 'transparent' && next.format === 'mp4') {
    if (patch.format === 'mp4') next.background = 'solid'
    else next.format = 'mov'
  }
  return next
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
