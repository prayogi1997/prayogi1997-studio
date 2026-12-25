/** iPhones and iPads before iOS 16.4 can only read pictures on the page, not in a worker. */
export const HAS_OFFSCREEN_CANVAS = typeof OffscreenCanvas !== 'undefined'

/** Small pictures get smoother when doubled. */
const MAX_ENLARGEMENT = 2

/** Reads a picture, not larger than `maxSide` pixels. */
export async function readPixels(file: Blob, maxSide: number) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This file could not be opened as a picture.')
  })
  const longest = Math.max(bitmap.width, bitmap.height)
  const scale = Math.min(MAX_ENLARGEMENT, maxSide / longest)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  if (Math.min(width, height) < 16) throw new Error('This picture is too small to trace.')
  const canvas = HAS_OFFSCREEN_CANVAS
    ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement('canvas'), { width, height })
  const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return context.getImageData(0, 0, width, height)
}
