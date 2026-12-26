// Pictures of single frames, made the same way as the video.
import { buildPreviewDocument } from './previewDocument'
import { getDimensions, type VideoSettings } from './video'
import { IS_WEBSITE } from './website'

/** PNG pictures of these frames, see-through where the video is. `width` is that of the video if left out. */
export async function takeStills(
  code: string,
  settings: VideoSettings,
  frames: number[],
  width = getDimensions(settings.resolution, settings.aspectRatio).width,
): Promise<Blob[]> {
  if (IS_WEBSITE) {
    const { captureStills } = await import('../mobile/renderOnDevice')
    return captureStills(code, settings, frames, width)
  }
  const response = await fetch('/api/render/stills', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html: buildPreviewDocument(code), settings, frames, width }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.message)
  return body.map(
    (data: string) =>
      new Blob([Uint8Array.from(atob(data), (character) => character.charCodeAt(0))], { type: 'image/png' }),
  )
}

/** The pixels of a picture (RGBA), made smaller to `width`. */
export async function readStill(still: Blob, width: number, height?: number) {
  const bitmap = await createImageBitmap(still)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height ?? Math.round((width * bitmap.height) / bitmap.width)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** A JPG has no transparency, so that becomes white. */
export async function toPicture(
  picture: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  type: 'png' | 'jpg',
) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')!
  if (type === 'jpg') {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, width, height)
  const file = await new Promise<Blob | null>((resolve) => 
    canvas.toBlob(resolve, type === 'jpg' ? 'image/jpeg' : 'image/png', 0.95),
  )
  canvas.width = 0 // gives the memory back right away
  if (!file) throw new Error('The picture could not be made.')
  return file
}
