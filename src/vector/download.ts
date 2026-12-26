import { zip, type Zippable } from 'fflate'
import { saveFile } from '../lib/saveFile'
import { toPicture } from '../lib/stills'
import type { VectorFile } from './exportVector'
import type { Picture } from './useVectorStore'

export type VectorOutput = Pick<VectorFile, 'svg' | 'eps' | 'width' | 'height'> & { name: string }

export const FORMATS = ['eps', 'svg', 'png', 'jpg'] as const
export type Format = (typeof FORMATS)[number]

/** The vector as pixels, in the size of its artboard. Only a PNG can be see-through. */
export async function drawVector({ svg, width, height }: Omit<VectorOutput, 'name' | 'eps'>, type: 'png' | 'jpg') {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return await toPicture(image, width, height, type)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function saveVector(file: VectorOutput, format: Format) {
  const name = `${file.name}.${format}`
  if (format === 'svg') saveFile(file.svg, name, 'image/svg+xml')
  else if (format === 'eps') saveFile(file.eps, name, 'application/postscript')
  else {
    const picture = await drawVector(file, format)
    saveFile(picture, name, picture.type)
  }
}

/** One ZIP with a folder for each format. */
export async function downloadFiles(outputs: VectorOutput[], zipName: string, withPictures: boolean) {
  const encoder = new TextEncoder()
  const files: Zippable = {}
  for (const output of outputs) {
    let unique = output.name
    for (let i = 2; `EPS/${unique}.eps` in files; i++) unique = `${output.name}-${i}`
    files[`EPS/${unique}.eps`] = encoder.encode(output.eps)
    files[`SVG/${unique}.svg`] = encoder.encode(output.svg)
    if (!withPictures) continue
    for (const type of ['png', 'jpg'] as const) {
      const picture = await drawVector(output, type)
      // These are compressed already.
      files[`${type.toUpperCase()}/${unique}.${type}`] = [new Uint8Array(await picture.arrayBuffer()), { level: 0 }]
    }
  }
  return new Promise<void>((resolve, reject) => {
    zip(files, (error, data) => {
      if (error) return reject(error)
      saveFile(data as BlobPart, zipName, 'application/zip')
      resolve()
    })
  })
}

export const downloadAll = (pictures: Picture[], withPictures: boolean) =>
  downloadFiles(
    pictures.flatMap(({ name, result }) => (result ? [{ ...result, name }] : [])),
    'vectors.zip',
    withPictures,
  )
