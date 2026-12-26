import { canLimitSize, getDeviceBitrate } from './fileSize'
import { buildPreviewDocument } from './previewDocument'
import { takeStills } from './stills'
import type { VideoSettings } from './video'
import { IS_WEBSITE } from './website'

/** Known without trying: the website chooses how many bits a second gets. */
export const getKnownSize = (settings: VideoSettings) =>
  IS_WEBSITE && canLimitSize(settings, IS_WEBSITE)
    ? (getDeviceBitrate(settings) * settings.duration) / 8
    : undefined

/** Makes a small part of the video to find out how large all of it will be, in bytes. */
export async function estimateSize(code: string, settings: VideoSettings, signal: AbortSignal): Promise<number> {
  const total = settings.duration * settings.fps
  if (IS_WEBSITE) {
    const frames = [0.2, 0.5, 0.8].map((part) => Math.floor(total * part))
    const stills = await takeStills(code, settings, frames)
    return (stills.reduce((sum, { size }) => sum + size, 0) / stills.length) * total
  }
  const response = await fetch('/api/render/estimate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html: buildPreviewDocument(code), settings }),
    signal,
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.message)
  return body.size
}
