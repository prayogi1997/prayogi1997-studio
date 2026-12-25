import { exportVector, type VectorFile } from './exportVector.ts'
import { flatten } from './flatten.ts'
import type { VectorOptions } from './options.ts'
import { trace } from './trace.ts'

export interface TraceRequest {
  id: string
  file: Blob
  options: VectorOptions
}

export interface TraceResult extends VectorFile {
  shapes: number
  colors: number
  gradients: number
}

export type TraceResponse =
  | { id: string; result: TraceResult }
  | { id: string; error: string }

/** More pixels cost time without making better curves. Small pictures get smoother when doubled. */
const MAX_SIDE = 2048
const MAX_ENLARGEMENT = 2

async function readPixels(file: Blob) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('This file could not be opened as a picture.')
  })
  const longest = Math.max(bitmap.width, bitmap.height)
  const scale = Math.min(MAX_ENLARGEMENT, MAX_SIDE / longest)
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  if (Math.min(width, height) < 16) throw new Error('This picture is too small to trace.')
  const context = new OffscreenCanvas(width, height).getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return context.getImageData(0, 0, width, height)
}

self.onmessage = async ({ data: { id, file, options } }: MessageEvent<TraceRequest>) => {
  let response: TraceResponse
  try {
    const { data, width, height } = await readPixels(file)
    const picture = flatten(data, width, height, options)
    const shapes = trace(picture, options.detail)
    if (shapes.length === 0) {
      throw new Error('Nothing is left to trace. Keep the background, or choose more detail.')
    }
    const result = {
      ...exportVector(shapes, picture, options.artboard),
      shapes: shapes.length,
      colors: new Set(shapes.map(({ paint }) => paint).filter((p) => typeof p === 'string')).size,
      gradients: shapes.filter(({ paint }) => typeof paint !== 'string').length,
    }
    response = { id, result }
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) }
  }
  self.postMessage(response)
}
