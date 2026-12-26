import { zip } from 'fflate'
import { saveFile } from '../lib/saveFile'
import type { Picture } from './useVectorStore'

export function downloadPicture({ name, result }: Picture, format: 'svg' | 'eps') {
  if (!result) return
  saveFile(result[format], `${name}.${format}`, format === 'svg' ? 'image/svg+xml' : 'application/postscript')
}

/** One ZIP with a folder for each format. */
export function downloadAll(pictures: Picture[]) {
  const encoder = new TextEncoder()
  const files: Record<string, Uint8Array> = {}
  for (const { name, result } of pictures) {
    if (!result) continue
    let unique = name
    for (let i = 2; `EPS/${unique}.eps` in files; i++) unique = `${name}-${i}`
    files[`EPS/${unique}.eps`] = encoder.encode(result.eps)
    files[`SVG/${unique}.svg`] = encoder.encode(result.svg)
  }
  return new Promise<void>((resolve, reject) => {
    zip(files, (error, data) => {
      if (error) return reject(error)
      saveFile(data as BlobPart, 'vectors.zip', 'application/zip')
      resolve()
    })
  })
}
