import { Clapperboard, Copy, FolderDown, LoaderCircle, Spline } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { AppHeader, headerButton } from '../components/AppHeader'
import { t, trError } from '../lib/i18n'
import { saveFile } from '../lib/saveFile'
import { getDimensions } from '../lib/video'
import { loadRender, useRenderStore } from '../store/useRenderStore'
import { useVectorStore } from '../vector/useVectorStore'
import { type Item, makePackage } from './makePackage'
import {
  ADOBE_CATEGORIES,
  EMPTY,
  findProblems,
  MAX_DESCRIPTION,
  MAX_KEYWORDS,
  MAX_TITLE,
  type Metadata,
  readKeywords,
  SHUTTERSTOCK_CATEGORIES,
} from './metadata'
import { setMetadata, useMetadataStore } from './useMetadataStore'

const input =
  'w-full rounded-lg border border-line bg-inset px-3 text-ink placeholder:text-muted pointer-coarse:text-base'

function useItems(): Item[] {
  const items = useMetadataStore((s) => s.items)
  const pictures = useVectorStore((s) => s.pictures)
  const jobs = useRenderStore((s) => s.jobs)
  return [
    ...pictures.flatMap((picture): Item[] => {
      const { id, name, result } = picture
      return result ? [{ kind: 'vector', id, name, picture, metadata: items[id] ?? EMPTY }] : []
    }),
    ...jobs.flatMap((job): Item[] => {
      const { id, name, status } = job
      return status === 'done'
        ? [{ kind: 'video', id, name: name ?? t('Untitled video'), job, metadata: items[id] ?? EMPTY }]
        : []
    }),
  ]
}

function Field({ label, count, children }: { label: string; count?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-sm text-muted">
      <span className="flex justify-between gap-3">
        {label}
        {count && <span className="tabular-nums">{count}</span>}
      </span>
      {children}
    </label>
  )
}

function describe(item: Item) {
  if (item.kind === 'vector') return 'EPS, SVG, JPG'
  const { format, resolution, aspectRatio, fps, duration } = item.job.settings
  const { width, height } = getDimensions(resolution, aspectRatio)
  return t('{format}, {width} × {height}, {fps} FPS, {duration} sec', { format: format.toUpperCase(), width, height, fps, duration })
}

const isSolid = (item: Item) => item.kind === 'video' && item.job.settings.background === 'solid'

function ItemForm({ item, isLeft, onToggle, onCopy }: { item: Item; isLeft: boolean; onToggle: () => void; onCopy?: () => void }) {
  const { id, name, metadata } = item
  const { title, description, keywords, adobe, shutterstock } = metadata
  const change = (patch: Partial<Metadata>) => setMetadata([id], patch)
  const problems = findProblems(metadata, isSolid(item))
  return (
    <li aria-label={name} className={`rounded-xl border border-line bg-panel p-4 ${isLeft ? 'opacity-60' : ''}`}>
      <div className="mb-4 flex items-center gap-3">
        <input type="checkbox" checked={!isLeft} onChange={onToggle} aria-label={t('Select {name}', { name })} className="size-5 shrink-0 accent-cyan" />
        <span className="checkerboard grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-line">
          {item.kind === 'vector' ? (
            <img src={item.picture.traced} alt="" className="size-full object-contain" />
          ) : (
            <Clapperboard className="size-6 text-violet" aria-hidden />
          )}
        </span>
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{name}</h2>
          <p className="text-sm text-muted tabular-nums">{describe(item)}</p>
        </div>
      </div>
      {!isLeft && (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t('Title')} count={`${title.trim().length}/${MAX_TITLE}`}>
              <input value={title} onChange={(event) => change({ title: event.target.value })} className={`${input} h-10 pointer-coarse:h-11`} />
            </Field>
            <Field label={t('Description for Shutterstock')} count={`${description.trim().length}/${MAX_DESCRIPTION}`}>
              <input
                value={description}
                placeholder={t('Empty: same as the title')}
                onChange={(event) => change({ description: event.target.value })}
                className={`${input} h-10 pointer-coarse:h-11`}
              />
            </Field>
            <div className="md:col-span-2">
              <Field label={t('Keywords, separated by commas, the most important first')} count={`${readKeywords(keywords).length}/${MAX_KEYWORDS}`}>
                <textarea rows={3} value={keywords} onChange={(event) => change({ keywords: event.target.value })} className={`${input} py-2`} />
              </Field>
            </div>
            <Field label={t('Adobe Stock category')}>
              <select value={adobe} onChange={(event) => change({ adobe: Number(event.target.value) })} className={`${input} h-10 pointer-coarse:h-11`}>
                <option value={0}>{t('Choose')}</option>
                {ADOBE_CATEGORIES.map((category, i) => (
                  <option key={category} value={i + 1}>
                    {category}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 items-end gap-3">
              {([0, 1] as const).map((place) => (
                <Field key={place} label={place ? t('Second category') : t('Shutterstock category')}>
                  <select
                    value={shutterstock[place]}
                    onChange={(event) => change({ shutterstock: shutterstock.with(place, event.target.value) as [string, string] })}
                    className={`${input} h-10 pointer-coarse:h-11`}
                  >
                    <option value="">{place ? t('None') : t('Choose')}</option>
                    {SHUTTERSTOCK_CATEGORIES.map((category) => (
                      <option key={category}>{category}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3 text-sm">
            <ul aria-label={t('To do')} className="text-amber-300">
              {problems.map((problem) => (
                <li key={problem}>{t(problem)}</li>
              ))}
            </ul>
            {onCopy && (
              <button type="button" onClick={onCopy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 hover:bg-raised pointer-coarse:h-11">
                <Copy className="size-4" aria-hidden />
                {t('Use keywords and categories for all')}
              </button>
            )}
          </div>
        </>
      )}
    </li>
  )
}

export default function UploadApp() {
  useEffect(() => void loadRender(), [])
  const items = useItems()
  const [left, setLeft] = useState<string[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const chosen = items.filter(({ id }) => !left.includes(id))
  const unfinished = chosen.filter((item) => findProblems(item.metadata, isSolid(item)).length).length

  async function download() {
    setError('')
    setProgress(0)
    try {
      saveFile(await makePackage(chosen, setProgress), 'upload.zip', 'application/zip')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    }
    setProgress(null)
  }

  return (
    <div className="flex min-h-full flex-col">
      <AppHeader title={`Prayogi1997 ${t('Upload package')}`}>
        <button
          type="button"
          disabled={!chosen.length || progress !== null}
          onClick={() => void download()}
          className={`${headerButton} bg-emerald-400 text-emerald-950 enabled:hover:bg-emerald-300`}
        >
          {progress === null ? <FolderDown className="size-4" aria-hidden /> : <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {progress === null
            ? t('Download package (ZIP)')
            : t('Packing {n} of {total}', { n: progress + 1, total: chosen.length })}
        </button>
      </AppHeader>
      <main className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        {error && <p role="alert" className="mb-4 text-amber-300">{trError(error)}</p>}
        {items.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-lg font-semibold">{t('Nothing to pack yet')}</p>
            <p className="mx-auto mt-1 max-w-lg text-muted">
              {t('Finished videos and vector pictures appear here. Keep the app open: they are gone after closing it.')}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <a href="#/motion" className={`${headerButton} border border-line hover:bg-raised`}>
                <Clapperboard className="size-4 text-violet" aria-hidden />
                Html to Video Motion
              </a>
              <a href="#/vector" className={`${headerButton} border border-line hover:bg-raised`}>
                <Spline className="size-4 text-cyan" aria-hidden />
                Image to Vector
              </a>
            </div>
          </div>
        ) : (
          <>
            <p className="mb-5 text-sm text-muted">
              {t('The ZIP holds the files and one CSV each for Adobe Stock and Shutterstock. The CSV files name the EPS files and the videos, so upload those. The JPG files are previews.')}{' '}
              {unfinished > 0 && <span className="text-amber-300">{t('Titles or keywords are not complete yet: {n}', { n: unfinished })}</span>}
            </p>
            <ul aria-label={t('Files')} className="flex flex-col gap-4">
              {items.map((item) => (
                <ItemForm
                  key={item.id}
                  item={item}
                  isLeft={left.includes(item.id)}
                  onToggle={() => setLeft(left.includes(item.id) ? left.filter((id) => id !== item.id) : [...left, item.id])}
                  onCopy={
                    chosen.length > 1
                      ? () => {
                          const { keywords, adobe, shutterstock } = item.metadata
                          setMetadata(chosen.map(({ id }) => id), { keywords, adobe, shutterstock })
                        }
                      : undefined
                  }
                />
              ))}
            </ul>
            <p className="mt-5 text-sm text-muted">
              {t('Made with AI, also when AI only wrote the code? Shutterstock does not take it, and Adobe Stock wants it to be labeled.')}
            </p>
          </>
        )}
      </main>
    </div>
  )
}
