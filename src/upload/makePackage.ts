// One ZIP with everything a stock site needs.
import type { RenderJob } from '../lib/renderJob'
import { toJpg } from '../lib/stills'
import { downloadUrl } from '../store/useRenderStore'
import type { Picture } from '../vector/useVectorStore'
import { type Metadata, type Row, toAdobeCsv, toShutterstockCsv } from './metadata'
import { type ZipEntry, zipBlobs } from './zipBlobs'

export type Item = { id: string; name: string; metadata: Metadata } & (
  | { kind: 'vector'; picture: Picture }
  | { kind: 'video'; job: RenderJob }
)

async function drawSvg(svg: string, width: number, height: number) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return await toJpg(image, width, height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function loadVideo(job: RenderJob) {
  const response = await fetch(downloadUrl(job)).catch(() => undefined)
  if (!response?.ok) throw new Error('This video is no longer available.')
  return response.blob()
}

/** The names in the CSV files have to match those of the files, so they are simple and unique. */
export function nameFiles(items: Item[]) {
  const used = new Set<string>()
  return items.map(({ name }) => {
    const base = name.normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file'
    let unique = base
    for (let i = 2; used.has(unique.toLowerCase()); i++) unique = `${base}-${i}`
    used.add(unique.toLowerCase())
    return unique
  })
}

export async function makePackage(items: Item[], onProgress: (done: number) => void) {
  const names = nameFiles(items)
  const entries: ZipEntry[] = []
  const rows: Row[] = []
  for (const [i, item] of items.entries()) {
    onProgress(i)
    const { metadata } = item
    if (item.kind === 'vector') {
      const { svg, eps, width, height } = item.picture.result!
      entries.push(
        { name: `EPS/${names[i]}.eps`, content: new Blob([eps]) },
        { name: `SVG/${names[i]}.svg`, content: new Blob([svg]) },
        { name: `JPG/${names[i]}.jpg`, content: await drawSvg(svg, width, height) },
      )
      rows.push({ fileName: `${names[i]}.eps`, metadata, isVector: true })
    } else {
      const fileName = `${names[i]}.${item.job.settings.format}`
      entries.push({ name: `Video/${fileName}`, content: await loadVideo(item.job) })
      rows.push({ fileName, metadata, isVector: false })
    }
  }
  entries.push(
    { name: 'adobe-stock.csv', content: new Blob([toAdobeCsv(rows)]) },
    { name: 'shutterstock.csv', content: new Blob([toShutterstockCsv(rows)]) },
  )
  return zipBlobs(entries)
}
