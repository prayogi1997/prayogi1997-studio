import { buildPreviewDocument } from './previewDocument'
import type { VideoSettings } from './video'
import { IS_WEBSITE } from './website'

async function takePicture(code: string, settings: VideoSettings) {
  if (IS_WEBSITE) {
    const { captureStill } = await import('../mobile/renderOnDevice')
    return captureStill(code, settings, 480)
  }
  const response = await fetch('/api/render/thumbnail', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html: buildPreviewDocument(code), settings }),
  })
  return response.ok ? response.blob() : undefined
}

/** A still from the middle of the video as a data: address, or undefined if that failed. */
export async function createThumbnail(code: string, settings: VideoSettings) {
  try {
    const picture = await takePicture(code, settings)
    if (!picture) return undefined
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
