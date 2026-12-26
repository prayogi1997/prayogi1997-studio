// How large a video becomes, and how to keep it below a limit.
import { getDimensions, type VideoSettings } from './video.ts'

/** In MB. */
export const SIZE_LIMITS = [25, 50, 100] as const
const MB = 1e6

export const formatSize = (bytes: number) =>
  bytes < MB ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / MB).toFixed(1)} MB`

/** ProRes and PNG always keep the full quality. Only the website makes a MOV with H.264. */
export const canLimitSize = ({ background, format }: VideoSettings, isWebsite: boolean) =>
  background === 'solid' && (format === 'mp4' || isWebsite)

const pixelsPerSecond = ({ resolution, aspectRatio, fps }: VideoSettings) => {
  const { width, height } = getDimensions(resolution, aspectRatio)
  return width * height * fps
}

/** Bits per second that fit in the limit, or Infinity. `spare`: seconds that may be needed on top. */
export const getLimitBitrate = ({ maxSize, duration }: VideoSettings, spare = 0) =>
  maxSize ? (maxSize * MB * 8 * 0.94) / (duration + spare) : Infinity

/** Bits per second on the website. */
export const getDeviceBitrate = (settings: VideoSettings) =>
  // About as much as stock sites expect: 25 Mbit/s for 1080p at 30 frames per second.
  Math.round(Math.min((pixelsPerSecond(settings) * 25e6) / (1920 * 1080 * 30), getLimitBitrate(settings)))

/** So little for every pixel that the picture gets blocky. */
export const isLimitTooSmall = (settings: VideoSettings) =>
  getLimitBitrate(settings) / pixelsPerSecond(settings) < 0.03

export const isOverLimit = (settings: VideoSettings, bytes: number, isWebsite: boolean) =>
  !!settings.maxSize && canLimitSize(settings, isWebsite) && bytes > settings.maxSize * MB
