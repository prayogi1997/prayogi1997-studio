import { Download, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { t, trError } from '../lib/i18n'
import { type Format, FORMATS, saveVector, type VectorOutput } from './download'
import { useVectorStore } from './useVectorStore'

const button =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:h-11'

/** One button for each format. `label` comes before the format in the name of the button. */
export function DownloadButtons({ file, label = '' }: { file?: VectorOutput; label?: string }) {
  const [busy, setBusy] = useState<Format | null>(null)
  const [error, setError] = useState('')

  async function save(format: Format) {
    setBusy(format)
    setError('')
    try {
      await saveVector(file!, format)
    } catch {
      setError('The picture could not be made.')
    }
    setBusy(null)
  }

  return (
    <>
      {FORMATS.map((format) => {
        const Icon = busy === format ? LoaderCircle : Download
        return (
          <button
            key={format}
            type="button"
            aria-label={t('Download {name}', { name: `${label}${format.toUpperCase()}` })}
            disabled={!file || busy !== null}
            onClick={() => void save(format)}
            className={button}
          >
            <Icon className={`size-4 text-emerald-300 ${busy === format ? 'animate-spin' : ''}`} aria-hidden />
            {format.toUpperCase()}
          </button>
        )
      })}
      {error && (
        <p role="alert" className="text-sm text-amber-300">
          {trError(error)}
        </p>
      )}
    </>
  )
}

/** Whether a ZIP also gets pixels, which make it much larger. */
export function PicturesSwitch() {
  const withPictures = useVectorStore((s) => s.withPictures)
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        checked={withPictures}
        onChange={(event) => useVectorStore.setState({ withPictures: event.target.checked })}
        className="size-4 accent-cyan pointer-coarse:size-5"
      />
      {t('With PNG and JPG')}
    </label>
  )
}
