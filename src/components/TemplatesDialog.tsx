import { Film, Trash2, X, Zap } from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { addImage, deleteProject, listProjects, putProject, type SavedProject } from '../lib/savedDb'
import { TEMPLATES } from '../lib/templates'
import { createThumbnail } from '../lib/thumbnail'
import { applySettings, DEFAULT_SETTINGS, GREEN_SCREEN, type VideoSettings } from '../lib/video'
import { IS_WEBSITE } from '../lib/website'
import { usePlaybackStore } from '../store/usePlaybackStore'
import { queueRender } from '../store/useRenderStore'
import { useStudioStore } from '../store/useStudioStore'
import { t } from '../lib/i18n'

/**
 * The website keeps the chosen background and format. Only when no color was ever chosen, a green
 * screen is used, because the templates have no background of their own.
 */
const templateBackground = ({ backdrop }: VideoSettings): Partial<VideoSettings> =>
  IS_WEBSITE ? { backdrop: backdrop ?? GREEN_SCREEN } : { background: 'transparent' }

const STORAGE_ERROR =
  'The browser could not open or change your saved videos. Check that the disk has free space.'

function Card({
  name,
  detail,
  image,
  onOpen,
  children,
}: {
  name: string
  detail: string
  /** Address of the picture. Without one, an icon is shown. */
  image?: string
  onOpen: () => void
  children?: ReactNode
}) {
  return (
    <li className="relative">
      <button
        type="button"
        aria-label={t('Open {name}', { name })}
        onClick={onOpen}
        className="block w-full overflow-hidden rounded-lg border border-line bg-panel text-left transition-colors hover:border-cyan"
      >
        {/* A mid tone, so light and dark parts of a transparent video both show. */}
        <span className="relative grid aspect-video place-items-center bg-[#6d7f9c]">
          {image ? (
            <img src={image} alt="" className="absolute inset-0 size-full object-contain" />
          ) : (
            <Film className="size-8 text-ink/60" strokeWidth={1.25} aria-hidden />
          )}
        </span>
        <span className="block px-3 py-2.5 pr-12">
          <span className="block truncate font-semibold">{name}</span>
          <span className="block text-sm text-muted">{detail}</span>
        </span>
      </button>
      {children}
    </li>
  )
}

export function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const code = useStudioStore((s) => s.code)
  const settings = useStudioStore((s) => s.settings)
  const openProject = useStudioStore((s) => s.openProject)
  const [projects, setProjects] = useState<SavedProject[]>([])
  const [deleted, setDeleted] = useState<SavedProject | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [name, setName] = useState('')
  const [failed, setFailed] = useState(false)

  /** Run a change if there is one, then show what is really stored. */
  async function sync(change?: Promise<unknown>) {
    try {
      await change
      setProjects(await listProjects())
      setFailed(false)
      return true
    } catch {
      setFailed(true)
      return false
    }
  }

  useEffect(() => {
    dialogRef.current?.showModal()
    void sync()
  }, [])

  const trimmedName = name.trim()
  const existing = projects.find((p) => p.name.toLowerCase() === trimmedName.toLowerCase())

  async function handleSave(event: FormEvent) {
    event.preventDefault()
    const id = existing?.id ?? crypto.randomUUID()
    const project = { id, name: trimmedName, code, settings, savedAt: Date.now() }
    if (!(await sync(putProject(project)))) return
    setName('')
    // The picture takes a few seconds, so the code is stored first.
    const image = await createThumbnail(code, settings)
    if (image) await sync(addImage(project, image))
  }

  async function handleDelete(project: SavedProject) {
    if (!(await sync(deleteProject(project.id)))) return
    setDeleted(project)
    setSelected((ids) => ids.filter((id) => id !== project.id))
  }

  /** Every video keeps the settings it was saved with. */
  async function renderSelected() {
    dialogRef.current?.close()
    for (const project of projects.filter((p) => selected.includes(p.id))) {
      const settings = applySettings(DEFAULT_SETTINGS, project.settings)
      if (!(await queueRender({ code: project.code, settings, name: project.name }))) return
    }
  }

  function open(nextCode: string, patch: Partial<VideoSettings>) {
    openProject(nextCode, patch)
    usePlaybackStore.getState().seek(0)
    usePlaybackStore.getState().setPlaying(true)
    dialogRef.current?.close()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="templates-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) dialogRef.current.close() // the backdrop
      }}
      className="m-auto h-[min(760px,88dvh)] w-[min(1080px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-desk text-ink backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-line py-3 pr-3 pl-5">
          <h2 id="templates-title" className="text-lg font-bold">
            {t('Templates')}
          </h2>
          <button
            type="button"
            aria-label={t('Close')}
            onClick={() => dialogRef.current?.close()}
            className="grid size-9 place-items-center rounded-lg hover:bg-raised"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <p className="mb-4 text-sm text-muted">
            {IS_WEBSITE
              ? t('These have no background of their own. Choose a color, or Transparent, under Video output.')
              : t('These have a transparent background, so you can place them over another video.')}{' '}
            {t('Change the text and colors near the top of the code.')}
          </p>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TEMPLATES.map((template) => (
              <Card
                key={template.name}
                name={template.name}
                detail={t('{n} seconds', { n: template.duration })}
                image={template.image}
                onOpen={() =>
                  open(template.code, {
                    duration: template.duration,
                    ...templateBackground(settings),
                  })
                }
              />
            ))}
          </ul>

          <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold">{t('Saved by you')}</h3>
            {code.trim() && (
              <form onSubmit={handleSave} className="flex min-w-0 gap-2">
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  aria-label={t('Name for the current code')}
                  placeholder={t('Name for the current code')}
                  className="h-10 w-64 min-w-0 rounded-lg border border-line bg-inset px-3 text-sm placeholder:text-muted"
                />
                <button
                  type="submit"
                  disabled={!trimmedName}
                  className="h-10 rounded-lg bg-cyan px-4 text-sm font-semibold whitespace-nowrap text-desk transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {existing ? t('Replace saved') : t('Save')}
                </button>
              </form>
            )}
          </div>

          {failed && (
            <p role="alert" className="mb-4 text-sm text-amber-300">
              {t(STORAGE_ERROR)}
            </p>
          )}
          {deleted && (
            <p role="status" className="mb-4 text-sm text-muted">
              {t('Deleted “{name}”.', { name: deleted.name })}{' '}
              <button
                type="button"
                className="font-semibold text-cyan underline"
                onClick={async () => {
                  if (await sync(putProject(deleted))) setDeleted(null)
                }}
              >
                {t('Undo delete')}
              </button>
            </p>
          )}
          {projects.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-cyan"
                  checked={selected.length === projects.length}
                  onChange={(event) =>
                    setSelected(event.target.checked ? projects.map((p) => p.id) : [])
                  }
                />
                {t('Select all')}
              </label>
              <button
                type="button"
                disabled={selected.length === 0}
                onClick={() => void renderSelected()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-linear-to-r from-[#2f62f0] to-[#8b3df5] px-4 font-semibold text-white transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Zap className="size-4 fill-current" aria-hidden />
                {t('Render selected')}
                {selected.length > 0 && ` (${selected.length})`}
              </button>
            </div>
          )}
          {projects.length === 0 ? (
            <p className="text-sm text-muted">
              {t('Nothing saved yet. Give the code in the editor a name and save it to open it again later.')}
            </p>
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {projects.map((project) => (
                <Card
                  key={project.id}
                  name={project.name}
                  detail={`${t('{n} seconds', { n: project.settings.duration })}, ${project.settings.aspectRatio}`}
                  image={project.image}
                  onOpen={() => open(project.code, { ...DEFAULT_SETTINGS, ...project.settings })}
                >
                  <label className="absolute top-2 left-2 grid size-9 cursor-pointer place-items-center rounded-lg bg-desk/80">
                    <input
                      type="checkbox"
                      aria-label={t('Select {name}', { name: project.name })}
                      className="size-4 cursor-pointer accent-cyan"
                      checked={selected.includes(project.id)}
                      onChange={(event) =>
                        setSelected((ids) =>
                          event.target.checked
                            ? [...ids, project.id]
                            : ids.filter((id) => id !== project.id),
                        )
                      }
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={t('Delete {name}', { name: project.name })}
                    onClick={() => void handleDelete(project)}
                    className="absolute right-2 bottom-3 grid size-9 place-items-center rounded-lg text-muted hover:bg-raised hover:text-ink"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </Card>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  )
}
