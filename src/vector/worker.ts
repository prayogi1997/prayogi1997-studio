import { exportVector, type VectorFile } from './exportVector.ts'
import { flatten } from './flatten.ts'
import type { VectorOptions } from './options.ts'
import { readPixels } from './readPixels.ts'
import { trace } from './trace.ts'

export interface TraceRequest {
  id: string
  /** A file, or its pixels when the worker cannot read them. */
  picture: Blob | ImageData
  /** Larger pictures are made smaller first. */
  maxSide: number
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

self.onmessage = async ({ data: request }: MessageEvent<TraceRequest>) => {
  const { id, picture: source, maxSide, options } = request
  let response: TraceResponse
  try {
    const pixels = source instanceof Blob ? await readPixels(source, maxSide) : source
    const { data, width, height } = pixels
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
