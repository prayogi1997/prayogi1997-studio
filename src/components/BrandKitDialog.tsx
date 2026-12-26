import { Download, FolderOpen, Palette, Pencil, Plus, Trash2, X } from 'lucide-react'
import { type ChangeEvent, type FormEvent, useRef, useState } from 'react'
import { BRAND_FILE, type BrandKit, MAX_COLORS, readKitFile, saveKitFile } from '../lib/brand'
import { FONT_NAMES, type FontName } from '../lib/fontNames'
import { t } from '../lib/i18n'
import { useBrandStore } from '../store/useBrandStore'
import { Dialog } from './Dialog'

const button =
  'inline-flex min-h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:min-h-11'
const field =
  'h-10 min-w-0 rounded-lg border border-line bg-inset px-3 text-sm text-ink pointer-coarse:h-11 pointer-coarse:text-base'

interface EditorProps {
  start: BrandKit
  /** Colors of the code that is open. */
  codeColors: string[]
  onSave: (kit: BrandKit) => void
  onCancel: () => void
}

function KitEditor({ start, codeColors, onSave, onCancel }: EditorProps) {
  const [kit, setKit] = useState(start)
  const update = (patch: Partial<BrandKit>) => setKit((old) => ({ ...old, ...patch }))
  const { name, colors } = kit

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) onSave({ ...kit, name: name.trim() })
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-xl flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm text-muted">
        {t('Name of the kit')}
        <input
          autoFocus
          value={name}
          maxLength={40}
          onChange={(event) => update({ name: event.target.value })}
          className={field}
        />
      </label>
      <fieldset>
        <legend className="mb-1.5 text-sm text-muted">{t('Colors')}</legend>
        <ul className="flex flex-wrap gap-3">
          {colors.map((color, i) => (
            <li key={i} className="flex items-center rounded-lg border border-line bg-inset">
              <input
                type="color"
                value={color}
                aria-label={t('Color {n}', { n: i + 1 })}
                onChange={(event) =>
                  update({ colors: colors.map((old, n) => (n === i ? event.target.value : old)) })
                }
                className="h-10 w-14 cursor-pointer bg-transparent p-1 pointer-coarse:h-11"
              />
              <button
                type="button"
                aria-label={t('Remove color {n}', { n: i + 1 })}
                onClick={() => update({ colors: colors.filter((_, n) => n !== i) })}
                className="grid size-9 place-items-center rounded-lg text-muted hover:text-ink pointer-coarse:size-11"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={colors.length >= MAX_COLORS}
            onClick={() => update({ colors: [...colors, '#3ad0e6'] })}
            className={button}
          >
            <Plus className="size-4" aria-hidden />
            {t('Add color')}
          </button>
          {codeColors.length > 0 && (
            <button
              type="button"
              onClick={() => update({ colors: codeColors.slice(0, MAX_COLORS) })}
              className={button}
            >
              {t('Take the colors of this code')}
            </button>
          )}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['titleFont', 'textFont'] as const).map((key) => (
          <label key={key} className="flex flex-col gap-1.5 text-sm text-muted">
            {key === 'titleFont' ? t('Font for titles') : t('Font for other texts')}
            <select
              value={kit[key]}
              onChange={(event) => update({ [key]: event.target.value as FontName })}
              className={field}
            >
              {FONT_NAMES.map((font) => (
                <option key={font}>{font}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!name.trim()}
          className="min-h-10 rounded-lg bg-cyan px-4 text-sm font-semibold text-desk transition enabled:hover:brightness-110 disabled:opacity-50 pointer-coarse:min-h-11"
        >
          {t('Save kit')}
        </button>
        <button type="button" onClick={onCancel} className={button}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  )
}

interface BrandKitDialogProps {
  codeColors: string[]
  /** Not given when the code has nothing to change. */
  onApply?: (kit: BrandKit) => void
  onClose: () => void
}

export function BrandKitDialog({ codeColors, onApply, onClose }: BrandKitDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { kits, save, remove, choose } = useBrandStore()
  const [edited, setEdited] = useState<BrandKit | null>(null)
  const [deleted, setDeleted] = useState<BrandKit | null>(null)
  const [failed, setFailed] = useState(false)

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so the same file can be chosen again
    if (!file) return
    try {
      save(await readKitFile(file))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  const startNew = () =>
    setEdited({
      ...{ id: crypto.randomUUID(), name: '', colors: [] },
      ...{ titleFont: 'Montserrat', textFont: 'Montserrat' },
    })

  return (
    <Dialog ref={ref} title={t('Brand kit')} onClose={onClose}>
      {edited ? (
        <KitEditor
          start={edited}
          codeColors={codeColors}
          onCancel={() => setEdited(null)}
          onSave={(kit) => {
            save(kit)
            setEdited(null)
          }}
        />
      ) : (
        <>
          <p className="mb-4 max-w-2xl text-sm text-muted">
            {t('Your own colors and fonts. Applying a kit changes all colors and fonts of the code. Black, white and grays stay.')}
          </p>
          <div className="mb-4 flex flex-wrap gap-2">
            <button type="button" onClick={startNew} className={button}>
              <Plus className="size-4" aria-hidden />
              {t('New kit')}
            </button>
            <button type="button" onClick={() => inputRef.current?.click()} className={button}>
              <FolderOpen className="size-4" aria-hidden />
              {t('Open kit file')}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept={`${BRAND_FILE},.json,application/json`}
              aria-label={t('Kit file')}
              className="hidden"
              onChange={open}
            />
          </div>
          {failed && (
            <p role="alert" className="mb-4 text-sm text-amber-300">
              {t('This is not a brand kit of this app. Choose a file that ends in .brand.json.')}
            </p>
          )}
          {deleted && (
            <p role="status" className="mb-4 text-sm text-muted">
              {t('Deleted “{name}”.', { name: deleted.name })}{' '}
              <button
                type="button"
                className="font-semibold text-cyan underline"
                onClick={() => {
                  save(deleted)
                  setDeleted(null)
                }}
              >
                {t('Undo delete')}
              </button>
            </p>
          )}
          {kits.length === 0 && <p className="text-sm">{t('No kits yet.')}</p>}
          <ul className="divide-y divide-line">
            {kits.map((kit) => {
              const { id, name, colors, titleFont, textFont } = kit
              return (
                <li key={id} aria-label={name} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="truncate font-semibold">{name}</p>
                    <p className="text-sm text-muted">
                      {titleFont === textFont ? titleFont : `${titleFont}, ${textFont}`}
                    </p>
                    <div className="mt-2 flex h-6 max-w-64 overflow-hidden rounded" aria-hidden>
                      {colors.map((color, i) => (
                        <span key={i} className="flex-1" style={{ background: color }} />
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!onApply}
                      title={onApply ? undefined : t('No colors or fonts were found in the code.')}
                      onClick={() => {
                        choose(id)
                        onApply?.(kit)
                        ref.current?.close()
                      }}
                      className={button}
                    >
                      <Palette className="size-4 text-cyan" aria-hidden />
                      {t('Apply kit')}
                    </button>
                    <button
                      type="button"
                      aria-label={t('Edit {name}', { name })}
                      title={t('Edit {name}', { name })}
                      onClick={() => setEdited(kit)}
                      className={button}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={t('Save {name} as a file', { name })}
                      title={t('Save as a file, for another device')}
                      onClick={() => saveKitFile(kit)}
                      className={button}
                    >
                      <Download className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={t('Delete {name}', { name })}
                      title={t('Delete {name}', { name })}
                      onClick={() => {
                        remove(id)
                        setDeleted(kit)
                      }}
                      className={button}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Dialog>
  )
}
