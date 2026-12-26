import { FolderDown, LoaderCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Segmented } from '../components/Segmented'
import { t } from '../lib/i18n'
import { downloadFiles } from './download'
import { PicturesSwitch } from './DownloadButtons'
import { applyEdits } from './edits'
import type { Artboard } from './options'
import { exportDrawing, findDrawings } from './splitSheet'
import { type Picture, useVectorStore } from './useVectorStore'

const GAPS = [
  { value: 0.004, label: 'Small' },
  { value: 0.015, label: 'Medium' },
  { value: 0.04, label: 'Large' },
]
const ARTBOARDS = [
  { value: 'square', label: 'Square' },
  { value: 'original', label: 'As the drawing' },
] as const
/** More are found when a photo falls apart into dots. */
const MAX_DRAWINGS = 200

/** Shows SVG files as pictures, for as long as the component is on the page. */
export function useImages(files: { svg: string }[]) {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const made = files.map(({ svg }) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))
    setUrls(made)
    return () => made.forEach((url) => URL.revokeObjectURL(url))
  }, [files])
  return urls
}

export function SheetDialog({ picture, onClose }: { picture: Picture; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [gap, setGap] = useState(0.015)
  const [artboard, setArtboard] = useState<Artboard>('square')
  const [name, setName] = useState(picture.name)
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set())
  const [error, setError] = useState('')

  const { parts, picture: size } = picture.result!
  const drawings = useMemo(
    () => findDrawings(applyEdits(parts, picture.edits), size.width, size.height, gap).slice(0, MAX_DRAWINGS),
    [parts, picture.edits, size, gap],
  )
  const files = useMemo(() => drawings.map((drawing) => exportDrawing(drawing, artboard)), [drawings, artboard])
  const images = useImages(files)
  const base = name.trim() || picture.name
  const named = files
    .map((file, i) => ({ ...file, name: `${base}-${String(i + 1).padStart(2, '0')}` }))
    .filter((_, i) => !left.has(i))

  const [isPacking, setIsPacking] = useState(false)
  async function download() {
    setIsPacking(true)
    setError('')
    try {
      await downloadFiles(named, `${base}-set.zip`, useVectorStore.getState().withPictures)
    } catch {
      setError(t('The ZIP file could not be made.'))
    }
    setIsPacking(false)
  }

  return (
    <Dialog ref={ref} title={t('Split into a set')} onClose={onClose}>
      <p className="mb-4 max-w-2xl text-sm text-muted">
        {t('Every drawing in the picture becomes a file of its own, without the background. Untick what you do not need.')}
      </p>
      <div className="mb-5 flex flex-wrap items-end gap-x-6 gap-y-4 text-sm text-muted">
        <div className="flex flex-col gap-1.5">
          {t('Join parts that are this far apart')}
          <Segmented
            label={t('Join parts that are this far apart')}
            options={GAPS}
            value={gap}
            onChange={(value) => {
              setGap(value)
              setLeft(new Set())
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          {t('Artboard')}
          <Segmented label={t('Artboard')} options={ARTBOARDS} value={artboard as 'square' | 'original'} onChange={setArtboard} />
        </div>
        <label className="flex flex-col gap-1.5">
          {t('Name')}
          <input
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            className="h-9 rounded-lg border border-line bg-inset px-3 text-ink pointer-coarse:h-11 pointer-coarse:text-base"
          />
        </label>
        <PicturesSwitch />
        <button
          type="button"
          disabled={!named.length || isPacking}
          onClick={() => void download()}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-400 px-4 font-semibold text-emerald-950 transition enabled:hover:bg-emerald-300 disabled:opacity-50 pointer-coarse:h-11"
        >
          {isPacking ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <FolderDown className="size-4" aria-hidden />}
          {t('Download {n} drawings (ZIP)', { n: named.length })}
        </button>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-amber-300">{error}</p>}
      {!files.length && <p className="text-sm">{t('No drawings were found on the background.')}</p>}
      <ul aria-label={t('Drawings')} className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
        {files.map((_, i) => (
          <li key={i}>
            <label className="block cursor-pointer rounded-lg border border-line bg-[#8b97ad] p-1.5 has-checked:border-cyan has-checked:ring-2 has-checked:ring-cyan">
              <input
                type="checkbox"
                checked={!left.has(i)}
                aria-label={t('Drawing {n}', { n: i + 1 })}
                onChange={() => setLeft(new Set(left.has(i) ? [...left].filter((n) => n !== i) : [...left, i]))}
                className="size-4 accent-cyan"
              />
              {images[i] && <img src={images[i]} alt="" className="aspect-square w-full object-contain" />}
            </label>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
