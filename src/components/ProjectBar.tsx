import { FolderOpen, History, Save } from 'lucide-react'
import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n'
import { PROJECT_FILE, readProjectFile, saveProjectFile } from '../lib/projectFile'
import { usePlaybackStore } from '../store/usePlaybackStore'
import { setSourceTab } from '../store/useSourceTab'
import { automaticName, getVideoName, MAX_NAME, useStudioStore } from '../store/useStudioStore'
import { HistoryDialog } from './HistoryDialog'

const button =
  'inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:h-11'

/** Name of the video, project files and earlier versions. */
export function ProjectBar() {
  const code = useStudioStore((s) => s.code)
  const name = useStudioStore((s) => s.name)
  const setName = useStudioStore((s) => s.setName)
  const inputRef = useRef<HTMLInputElement>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [failed, setFailed] = useState(false)

  function save() {
    const { settings } = useStudioStore.getState()
    saveProjectFile({ name: getVideoName() ?? '', code, settings })
  }

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so the same file can be chosen again
    if (!file) return
    try {
      if (/\.svg$/i.test(file.name)) {
        const { openSvg } = await import('../scene/openSvg')
        await openSvg(await file.text(), file.name.replace(/\.[^.]+$/, ''))
        setFailed(false)
        return
      }
      const project = await readProjectFile(file)
      useStudioStore.getState().openProject(project.code, project.settings, project.name)
      setSourceTab('code')
      usePlaybackStore.getState().seek(0)
      usePlaybackStore.getState().setPlaying(true)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  // The usual shortcut would save this web page.
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (useStudioStore.getState().code.trim() && !event.repeat) saveRef.current()
    }
    addEventListener('keydown', handleKey)
    return () => removeEventListener('keydown', handleKey)
  }, [])
  const saveRef = useRef(save)
  saveRef.current = save

  return (
    <section aria-label={t('Project')} className="shrink-0 border-b border-line py-2 pr-2 pl-4">
      <div className="flex items-center gap-1">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_NAME}
          aria-label={t('File name')}
          title={t('File name of the video. Size and speed are added by themselves.')}
          placeholder={automaticName(code) ?? t('File name')}
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-inset px-3 text-sm placeholder:text-muted pointer-coarse:h-11 pointer-coarse:text-base"
        />
        <button
          type="button"
          className={button}
          disabled={!code.trim()}
          aria-label={t('Save project file')}
          title={t('Save project file')}
          onClick={save}
        >
          <Save className="size-4" aria-hidden />
          <span className="max-sm:hidden">{t('Save')}</span>
        </button>
        <button
          type="button"
          className={button}
          aria-label={t('Open project file')}
          title={t('Open project file')}
          onClick={() => inputRef.current?.click()}
        >
          <FolderOpen className="size-4" aria-hidden />
          <span className="max-sm:hidden">{t('Open')}</span>
        </button>
        <button
          type="button"
          className={button}
          aria-label={t('History')}
          title={t('History')}
          onClick={() => setShowHistory(true)}
        >
          <History className="size-4" aria-hidden />
          <span className="max-sm:hidden">{t('History')}</span>
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={`${PROJECT_FILE},.json,application/json,.svg,image/svg+xml`}
        aria-label={t('Project file')}
        className="hidden"
        onChange={open}
      />
      {failed && (
        <p role="alert" className="pt-2 text-sm text-amber-300">
          {t('This is not a project file of this app. Choose a file that ends in .motion.json, or an SVG.')}
        </p>
      )}
      {showHistory && <HistoryDialog onClose={() => setShowHistory(false)} />}
    </section>
  )
}
