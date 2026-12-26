import { LoaderCircle, Scale } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { estimateSize, getKnownSize } from '../lib/estimateSize'
import { canLimitSize, formatSize, isLimitTooSmall, SIZE_LIMITS } from '../lib/fileSize'
import { t, trError } from '../lib/i18n'
import { MAX_SIZE_LIMIT } from '../lib/video'
import { IS_WEBSITE } from '../lib/website'
import { useStudioStore } from '../store/useStudioStore'
import { Segmented } from './Segmented'

const OPTIONS = [{ value: 0, label: 'No limit' }, ...SIZE_LIMITS.map((value) => ({ value: value as number, label: String(value) }))]

function LimitField() {
  const value = useStudioStore((s) => s.settings.maxSize ?? 0)
  const update = useStudioStore((s) => s.updateSettings)
  // Holds what is being typed, which may be empty for a moment.
  const [draft, setDraft] = useState<string | null>(null)
  const isCustom = !OPTIONS.some((option) => option.value === value)

  function handleType(text: string) {
    const digits = text.replace(/\D/g, '')
    setDraft(digits)
    if (Number(digits) > 0) update({ maxSize: Math.min(MAX_SIZE_LIMIT, Number(digits)) })
  }

  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <Segmented label={t('Size limit in MB')} options={OPTIONS} value={value} onChange={(maxSize) => update({ maxSize })} />
      </div>
      <label
        className={`flex w-20 shrink-0 cursor-text items-center gap-1 rounded-lg border bg-inset px-2.5 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-cyan ${
          isCustom ? 'border-cyan' : 'border-line'
        }`}
      >
        <input
          type="text"
          inputMode="numeric"
          maxLength={4}
          aria-label={t('Another limit in MB')}
          value={draft ?? (value || '')}
          onChange={(event) => handleType(event.target.value)}
          onFocus={(event) => event.target.select()}
          onBlur={() => setDraft(null)}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          className="w-full min-w-0 text-right font-semibold tabular-nums outline-none"
        />
        <span className="text-muted">MB</span>
      </label>
    </div>
  )
}

/** A limit for the size of the file, and how large it will be. */
export function SizeField() {
  const settings = useStudioStore((s) => s.settings)
  const code = useStudioStore((s) => s.code)
  const canLimit = canLimitSize(settings, IS_WEBSITE)
  const limit = canLimit && settings.maxSize ? settings.maxSize * 1e6 : Infinity
  const [measured, setMeasured] = useState<number>()
  const [isMeasuring, setIsMeasuring] = useState(false)
  const [error, setError] = useState('')
  const running = useRef<AbortController>(undefined)

  // Everything but the limit itself changes what was measured.
  const { maxSize: _, ...measuredSettings } = settings
  useEffect(() => {
    setMeasured(undefined)
    setError('')
    return () => {
      running.current?.abort()
      setIsMeasuring(false)
    }
  }, [code, JSON.stringify(measuredSettings)])

  async function measure() {
    const controller = new AbortController()
    running.current = controller
    setIsMeasuring(true)
    setError('')
    try {
      const size = await estimateSize(code, settings, controller.signal)
      if (!controller.signal.aborted) setMeasured(size)
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
    }
    if (!controller.signal.aborted) setIsMeasuring(false)
  }

  const known = getKnownSize(settings)
  const size = known ?? measured
  return (
    <div className="flex flex-col gap-2 text-sm">
      {canLimit ? (
        <LimitField />
      ) : (
        <p className="text-muted">{t('This kind of MOV always keeps the full quality, so its size cannot be limited.')}</p>
      )}
      {canLimit && !!settings.maxSize && isLimitTooSmall(settings) && (
        <p role="alert" className="text-amber-300">
          {t('This limit is too small for a sharp picture. Choose a larger one, 1080p, or a shorter video.')}
        </p>
      )}
      {size !== undefined ? (
        <p data-testid="estimate" className="text-muted">
          {known === undefined
            ? t('Expected file size: about {size}', { size: formatSize(Math.min(size, limit)) })
            : t('Expected file size: at most about {size}', { size: formatSize(known) })}
        </p>
      ) : (
        <button
          type="button"
          disabled={isMeasuring || !code.trim()}
          onClick={() => void measure()}
          className="inline-flex h-9 items-center gap-2 self-start rounded-lg border border-line px-3 transition-colors enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:h-11"
        >
          {isMeasuring ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Scale className="size-4 text-cyan" aria-hidden />}
          {isMeasuring ? t('Trying a part of the video…') : t('Estimate the file size')}
        </button>
      )}
      {error && (
        <p role="alert" className="text-amber-300">
          {trError(error)}
        </p>
      )}
    </div>
  )
}
