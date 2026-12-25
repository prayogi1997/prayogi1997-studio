import { buildPreviewDocument } from './previewDocument'
import type { VideoSettings } from './video'

/** A still from the middle of the video as a data: address, or undefined if that failed. */
export async function createThumbnail(code: string, settings: VideoSettings) {
  try {
    const response = await fetch('/api/render/thumbnail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html: buildPreviewDocument(code), settings }),
    })
    if (!response.ok) return undefined
    const picture = await response.blob()
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => resolve(undefined)
      reader.readAsDataURL(picture)
    })
  } catch {
    return undefined // the gallery shows an icon instead
  }
}
