import { ClipboardCopy, LocateFixed } from 'lucide-react'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { showLine } from '../lib/editorLine'
import { type CodeError, describeError } from '../lib/errorReport'
import { t } from '../lib/i18n'
import { setSourceTab } from '../store/useSourceTab'
import { useStudioStore } from '../store/useStudioStore'

const button =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-ink transition-colors hover:bg-raised pointer-coarse:h-11'

export function CodeErrorMessage({ error }: { error: CodeError }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const { message, line } = error

  async function copy() {
    const { code, settings } = useStudioStore.getState()
    try {
      await navigator.clipboard.writeText(describeError(error, code, settings))
      setCopied('yes')
    } catch {
      setCopied('failed')
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-amber-300">
      <p role="alert" className="min-w-0 flex-1 basis-64 break-words">
        {line
          ? t('Error in your code, line {line}: {error}', { line, error: message })
          : t('Error in your code: {error}', { error: message })}
      </p>
      {line && (
        <button
          type="button"
          className={button}
          onClick={() => {
            flushSync(() => setSourceTab('code'))
            showLine(line)
          }}
        >
          <LocateFixed className="size-4" aria-hidden />
          {t('Show line')}
        </button>
      )}
      <button type="button" className={button} onClick={copy}>
        <ClipboardCopy className="size-4" aria-hidden />
        {copied === 'yes' ? t('Copied') : t('Copy for Claude')}
      </button>
      {copied === 'failed' && (
        <p role="alert" className="basis-full">
          {t('The browser blocked clipboard access.')}
        </p>
      )}
    </div>
  )
}
