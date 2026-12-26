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
  /** Film grain: 0 is off, 3 is strong. Transparent videos have none. */
  grain: number
  /** Fills what the code leaves transparent (#rrggbb). Only the website offers this. */
  backdrop?: string
  /** The largest file in MB. 0 is no limit. Formats that keep the full quality ignore it. */
  maxSize?: number
}

export const MAX_GRAIN = 3
export const GREEN_SCREEN = '#00b140'

export const DEFAULT_SETTINGS: VideoSettings = {
  duration: 10,
  aspectRatio: '16:9',
  resolution: '1080p',
  fps: 60,
  background: 'solid',
  format: 'mp4',
  grain: 0,
  maxSize: 0,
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

const isOneOf = <T>(value: unknown, allowed: readonly T[]) => allowed.includes(value as T)

/** In MB. */
export const MAX_SIZE_LIMIT = 4000
export const isMaxSize = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_SIZE_LIMIT

/** Keeps only settings that this app knows, from a file or an older version. */
export function readSettings(value: unknown): Partial<VideoSettings> {
  const s = (typeof value === 'object' && value !== null ? value : {}) as VideoSettings
  const isValid: Record<keyof VideoSettings, boolean> = {
    duration: Number.isInteger(s.duration) && s.duration >= MIN_DURATION && s.duration <= MAX_DURATION,
    aspectRatio: isOneOf(s.aspectRatio, ['16:9', '9:16']),
    resolution: isOneOf(s.resolution, ['1080p', '4k']),
    fps: isOneOf(s.fps, [30, 60]),
    background: isOneOf(s.background, ['solid', 'transparent']),
    format: isOneOf(s.format, ['mp4', 'mov']),
    grain: Number.isInteger(s.grain) && s.grain >= 0 && s.grain <= MAX_GRAIN,
    maxSize: isMaxSize(s.maxSize),
    backdrop: typeof s.backdrop === 'string' && /^#[0-9a-f]{6}$/i.test(s.backdrop),
  }
  return Object.fromEntries(
    Object.entries(s).filter(([key]) => isValid[key as keyof VideoSettings]),
  )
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
