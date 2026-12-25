import { zip } from 'fflate'
import type { Picture } from './useVectorStore'

function save(content: BlobPart, name: string, type: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  // An iPhone asks first, so the file has to stay available for a while.
  setTimeout(() => URL.revokeObjectURL(link.href), 300_000)
}

export function downloadPicture({ name, result }: Picture, format: 'svg' | 'eps') {
  if (!result) return
  save(result[format], `${name}.${format}`, format === 'svg' ? 'image/svg+xml' : 'application/postscript')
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
      save(data as BlobPart, 'vectors.zip', 'application/zip')
      resolve()
    })
  })
}
