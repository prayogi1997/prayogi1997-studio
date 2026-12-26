import { zip } from 'fflate'
import { saveFile } from '../lib/saveFile'
import type { Picture } from './useVectorStore'

interface VectorOutput {
  name: string
  svg: string
  eps: string
}

export const saveVector = (file: VectorOutput, format: 'svg' | 'eps') =>
  saveFile(
    file[format],
    `${file.name}.${format}`,
    format === 'svg' ? 'image/svg+xml' : 'application/postscript',
  )

export function downloadPicture({ name, result }: Picture, format: 'svg' | 'eps') {
  if (result) saveVector({ name, ...result }, format)
}

/** One ZIP with a folder for each format. */
export function downloadFiles(outputs: VectorOutput[], zipName: string) {
  const encoder = new TextEncoder()
  const files: Record<string, Uint8Array> = {}
  for (const { name, eps, svg } of outputs) {
    let unique = name
    for (let i = 2; `EPS/${unique}.eps` in files; i++) unique = `${name}-${i}`
    files[`EPS/${unique}.eps`] = encoder.encode(eps)
    files[`SVG/${unique}.svg`] = encoder.encode(svg)
  }
  return new Promise<void>((resolve, reject) => {
    zip(files, (error, data) => {
      if (error) return reject(error)
      saveFile(data as BlobPart, zipName, 'application/zip')
      resolve()
    })
  })
}

export const downloadAll = (pictures: Picture[]) =>
  downloadFiles(pictures.flatMap(({ name, result }) => (result ? [{ name, ...result }] : [])), 'vectors.zip')
