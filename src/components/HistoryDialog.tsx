import { History } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { t, useLanguage } from '../lib/i18n'
import { listVersions, type Version } from '../store/history'
import { useStudioStore } from '../store/useStudioStore'
import { Dialog } from './Dialog'

export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const language = useLanguage()
  const code = useStudioStore((s) => s.code)
  const openProject = useStudioStore((s) => s.openProject)
  const [versions, setVersions] = useState<Version[] | null>(null)
  useEffect(() => void listVersions().then(setVersions, () => setVersions([])), [])

  const time = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
  // What is in the editor now does not need to be brought back.
  const others = versions?.filter((version) => version.code !== code)

  return (
    <Dialog ref={ref} title={t('History')} onClose={onClose}>
      <p className="mb-4 text-sm text-muted">
        {t('Your code is saved here by itself while you work. The newest 30 versions stay in this browser.')}
      </p>
      {others?.length === 0 && <p className="text-sm">{t('No earlier versions yet.')}</p>}
      <ul className="divide-y divide-line">
        {others?.map((version) => (
          <li key={version.id} className="flex items-center gap-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {time.format(version.savedAt)}
                {version.name && `, ${version.name}`}
              </p>
              <p className="truncate font-mono text-sm text-muted">
                {t('{n} lines', { n: version.code.split('\n').length })}:{' '}
                {version.code.trim().slice(0, 120)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                openProject(version.code, version.settings, version.name)
                ref.current?.close()
              }}
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors hover:bg-raised pointer-coarse:h-11"
            >
              <History className="size-4" aria-hidden />
              {t('Restore')}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
