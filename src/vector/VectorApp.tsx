import { Clapperboard, FolderDown, History, ImagePlus, LoaderCircle, Spline, TriangleAlert, X } from 'lucide-react'
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react'
import { AppHeader, headerButton } from '../components/AppHeader'
import { CompareView } from './CompareView'
import { downloadAll } from './download'
import { DownloadButtons, PicturesSwitch } from './DownloadButtons'
import {
  addFiles,
  type Picture,
  removePicture,
  selectPicture,
  setEditing,
  useVectorStore,
} from './useVectorStore'
import { EditPanel } from './EditPanel'
import { isEdited } from './edits'
import { VectorSettings } from './VectorSettings'
import { t, tr, trError } from '../lib/i18n'

const ZOOMS = [
  { value: 1, label: 'Fit' },
  { value: 2, label: '200%' },
  { value: 4, label: '400%' },
]
/** Adobe Stock's limit. */
const MAX_FILE_BYTES = 45_000_000

const toolButton =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors pointer-coarse:h-11 enabled:hover:bg-raised disabled:opacity-50 aria-pressed:border-cyan aria-pressed:text-cyan'

function formatSize(bytes: number) {
  return bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`
}

const count = (n: number, noun: 'shape' | 'color' | 'gradient') =>
  n === 1 ? t(`1 ${noun}`) : t(`{n} ${noun}s`, { n })

function Viewer({ picture }: { picture: Picture }) {
  const [zoom, setZoom] = useState(1)
  const [showOutline, setShowOutline] = useState(false)
  const [showBefore, setShowBefore] = useState(false)
  const [animateError, setAnimateError] = useState('')
  const { name, result, status, error, edits } = picture
  const canCompare = isEdited(edits)

  async function animate() {
    setAnimateError('')
    try {
      const { openSvg } = await import('../scene/openSvg')
      await openSvg(result!.svg, name)
      location.hash = '#/motion'
    } catch (error) {
      setAnimateError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <div className="flex min-h-[420px] min-w-0 flex-1 flex-col lg:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-base font-semibold">{name}</h2>
          <p data-testid="summary" className="text-sm text-muted tabular-nums">
            {result
              ? `${count(result.shapes, 'shape')}, ${count(result.colors, 'color')}, ${result.gradients ? `${count(result.gradients, 'gradient')}, ` : ''} ${result.width} × ${result.height}, EPS ${formatSize(result.eps.length)}`
              : status === 'failed'
                ? t('No result')
                : t('Tracing…')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ZOOMS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={zoom === value}
              onClick={() => setZoom(value)}
              className={toolButton}
            >
              {tr(label)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={showOutline}
            onClick={() => setShowOutline(!showOutline)}
            className={toolButton}
          >
            <Spline className="size-4" aria-hidden />
            {t('Show outlines')}
          </button>
          {canCompare && (
            <button
              type="button"
              aria-pressed={showBefore}
              onClick={() => setShowBefore(!showBefore)}
              className={toolButton}
            >
              <History className="size-4" aria-hidden />
              {t('Before editing')}
            </button>
          )}
          <button type="button" disabled={status !== 'done'} onClick={() => void animate()} className={toolButton}>
            <Clapperboard className="size-4 text-cyan" aria-hidden />
            {t('Animate')}
          </button>
          <DownloadButtons key={picture.id} file={status === 'done' && result ? { ...result, name } : undefined} />
        </div>
      </div>
      {(error || animateError) && (
        <p role="alert" className="px-5 pb-3 text-sm text-amber-300">
          {trError(error || animateError)}
        </p>
      )}
      {result && result.eps.length > MAX_FILE_BYTES && (
        <p role="alert" className="px-5 pb-3 text-sm text-amber-300">
          {t('This EPS is larger than the 45 MB that Adobe Stock accepts. Use fewer colors or less detail.')}
        </p>
      )}
      <div className="relative min-h-0 flex-1 border-t border-line">
        <div className="absolute inset-0">
          <CompareView picture={picture} zoom={zoom} showOutline={showOutline} showBefore={showBefore && canCompare} />
        </div>
      </div>
    </div>
  )
}

function Tile({ picture, selected }: { picture: Picture; selected: boolean }) {
  const { id, name, status, traced, original } = picture
  return (
    <li className="group relative shrink-0">
      <button
        type="button"
        aria-label={t('Show {name}', { name })}
        aria-pressed={selected}
        title={name}
        onClick={() => selectPicture(id)}
        className="relative grid size-20 place-items-center overflow-hidden rounded-lg border border-line bg-[#6d7f9c] aria-pressed:border-cyan aria-pressed:ring-2 aria-pressed:ring-cyan"
      >
        <img src={traced ?? original} alt="" className="size-full object-contain" />
        {status !== 'done' && (
          <span className="absolute inset-0 grid place-items-center bg-desk/60">
            {status === 'failed' ? (
              <TriangleAlert className="size-5 text-amber-300" aria-label={t('Failed')} />
            ) : (
              <LoaderCircle
                className={`size-5 ${status === 'tracing' ? 'motion-safe:animate-spin' : 'opacity-40'}`}
                aria-hidden
              />
            )}
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label={t('Remove {name}', { name })}
        title={t('Remove')}
        onClick={() => removePicture(id)}
        className="absolute top-1 right-1 grid size-6 place-items-center rounded-md bg-desk/85 pointer-coarse:size-9 hover:bg-raised"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </li>
  )
}

export default function VectorApp() {
  const pictures = useVectorStore((s) => s.pictures)
  const isEditing = useVectorStore((s) => s.isEditing)
  const selectedId = useVectorStore((s) => s.selectedId)
  const selected = pictures.find(({ id }) => id === selectedId)
  const done = pictures.filter(({ status }) => status === 'done').length
  const isBusy = pictures.some(({ status }) => status === 'waiting' || status === 'tracing')
  const inputRef = useRef<HTMLInputElement>(null)
  const [isOver, setIsOver] = useState(false)
  const [notice, setNotice] = useState('')
  const [isPacking, setIsPacking] = useState(false)

  async function downloadZip() {
    setIsPacking(true)
    setNotice('')
    try {
      await downloadAll(pictures, useVectorStore.getState().withPictures)
    } catch {
      setNotice(t('The ZIP file could not be made.'))
    }
    setIsPacking(false)
  }

  function add(files: FileList | null) {
    if (!files?.length) return
    setNotice(addFiles(files) ? '' : t('Those files are not pictures. Choose PNG, JPG or WebP files.'))
  }
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    add(event.target.files)
    event.target.value = '' // so the same file can be chosen again
  }
  function handleDrop(event: DragEvent) {
    event.preventDefault()
    setIsOver(false)
    add(event.dataTransfer.files)
  }

  return (
    <div
      className="flex min-h-full flex-col lg:h-full lg:min-h-[640px]"
      onDragOver={(event) => {
        event.preventDefault()
        setIsOver(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false)
      }}
      onDrop={handleDrop}
    >
      <AppHeader title="Prayogi1997 Image to Vector">
        {pictures.length > 0 && <PicturesSwitch />}
        <button
          type="button"
          disabled={done === 0 || isBusy || isPacking}
          onClick={() => void downloadZip()}
          className={`${headerButton} bg-emerald-400 text-emerald-950 enabled:hover:bg-emerald-300`}
        >
          {isPacking ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <FolderDown className="size-4" aria-hidden />
          )}
          {isBusy ? t('Tracing, {done} of {total} done', { done, total: pictures.length }) : t('Download all (ZIP)')}
        </button>
      </AppHeader>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/bmp,image/gif"
        multiple
        aria-label={t('Add pictures')}
        className="hidden"
        onChange={handleChange}
      />
      {notice && (
        <p role="alert" className="border-b border-line px-5 py-2.5 text-sm text-amber-300">
          {notice}
        </p>
      )}
      <main className="flex min-h-0 flex-1 flex-col">
        {/* On small screens the pictures come before the settings. */}
        <div className="min-h-0 flex-1 max-lg:contents lg:grid lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className={`flex min-w-0 ${isOver ? 'outline-2 -outline-offset-4 outline-cyan' : ''}`}>
            {selected ? (
              <Viewer picture={selected} />
            ) : (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="m-5 flex min-h-80 flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-center transition-colors hover:border-cyan"
              >
                <ImagePlus className="mb-2 size-10 text-cyan" strokeWidth={1.25} aria-hidden />
                <span className="text-xl font-bold">
                  {t('Choose pictures')}
                  <span className="pointer-coarse:hidden">{t(', or drop them here')}</span>
                </span>
                <span className="max-w-md text-muted">
                  {t('PNG, JPG or WebP. Logos, icons and flat illustrations work best. Photos become many small shapes.')}
                </span>
              </button>
            )}
          </div>
          <div className="min-h-0 overflow-y-auto border-t border-line bg-panel max-lg:order-last lg:border-t-0 lg:border-l">
            <div role="tablist" aria-label={t('Vector output')} className="flex h-12 gap-4 border-b border-line px-4">
              {([false, true] as const).map((isEdit) => (
                <button
                  key={String(isEdit)}
                  type="button"
                  role="tab"
                  aria-selected={isEditing === isEdit}
                  onClick={() => setEditing(isEdit)}
                  className="border-y-2 border-transparent text-[15px] font-semibold text-muted transition-colors hover:text-ink aria-selected:border-b-cyan aria-selected:text-ink"
                >
                  {isEdit ? t('Edit picture') : t('Vector output')}
                </button>
              ))}
            </div>
            {isEditing ? <EditPanel picture={selected} /> : <VectorSettings />}
          </div>
        </div>
        {pictures.length > 0 && (
          <ul
            aria-label={t('Pictures')}
            className="flex shrink-0 gap-3 overflow-x-auto border-t border-line bg-panel p-4"
          >
            <li className="shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="grid size-20 place-items-center content-center gap-1 rounded-lg border-2 border-dashed border-line text-sm transition-colors hover:border-cyan"
              >
                <ImagePlus className="size-5 text-cyan" aria-hidden />
                {t('Add')}
              </button>
            </li>
            {pictures.map((picture) => (
              <Tile key={picture.id} picture={picture} selected={picture.id === selectedId} />
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
