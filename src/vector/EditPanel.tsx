import { Combine, LayoutGrid, Palette, RotateCcw, SquareSplitHorizontal, Trash2, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BrandKitDialog } from '../components/BrandKitDialog'
import { t } from '../lib/i18n'
import { applyPalette, isEdited, joinColors, NO_EDITS, readPalette, recolor, removeShapes, type Swatch } from './edits'
import type { Paint } from './flatten'
import { PatternDialog } from './PatternDialog'
import { SheetDialog } from './SheetDialog'
import { chooseShapes, editPicture, type Picture, undoEdit, useVectorStore } from './useVectorStore'

const MAX_SWATCHES = 80

const button =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-40 pointer-coarse:h-11'

const toCss = (paint: Paint) =>
  typeof paint === 'string'
    ? paint
    : `linear-gradient(90deg, ${paint.stops.map(({ offset, color }) => `rgb(${color.map(Math.round).join(' ')}) ${offset * 100}%`).join(', ')})`

export function EditPanel({ picture }: { picture?: Picture }) {
  const chosen = useVectorStore((s) => s.chosen)
  const [dialog, setDialog] = useState<'kit' | 'sheet' | 'pattern' | null>(null)
  const parts = picture?.result?.parts
  const edits = picture?.edits
  const palette = useMemo(() => (parts && edits ? readPalette(parts, edits) : []), [parts, edits])

  if (!picture || !parts || !edits) {
    return <p className="p-4 text-sm text-muted">{t('Add a picture first. When it is traced, you can edit it here.')}</p>
  }

  const { id, past } = picture
  const isChosen = ({ shapes }: Swatch) => shapes.every((i) => chosen.includes(i))
  const picked = palette.filter(isChosen)
  const toggle = (swatch: Swatch) =>
    chooseShapes(
      isChosen(swatch)
        ? chosen.filter((i) => !swatch.shapes.includes(i))
        : [...new Set([...chosen, ...swatch.shapes])],
    )

  function remove() {
    editPicture(id, removeShapes(edits!, chosen))
    chooseShapes([])
  }

  const kitColors = palette.flatMap(({ paint }) => (typeof paint === 'string' ? [paint] : []))
  return (
    <section aria-label={t('Edit picture')} className="flex flex-col gap-5 p-4">
      <p className="text-sm text-muted">
        {t('Click shapes in the picture or choose colors below. Hold Shift to choose several shapes.')}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!chosen.length || chosen.length >= parts.length - edits.removed.length} onClick={remove} className={button}>
          <Trash2 className="size-4" aria-hidden />
          {chosen.length ? t('Remove shapes ({n})', { n: chosen.length }) : t('Remove shapes')}
        </button>
        <button
          type="button"
          disabled={picked.length < 2 || !picked.some(({ paint }) => typeof paint === 'string')}
          onClick={() => {
            editPicture(id, joinColors(edits, picked))
            chooseShapes([])
          }}
          className={button}
        >
          <Combine className="size-4" aria-hidden />
          {t('Join colors')}
        </button>
        <button type="button" disabled={!past.length} onClick={() => undoEdit(id)} className={button}>
          <Undo2 className="size-4" aria-hidden />
          {t('Undo')}
        </button>
        <button type="button" disabled={!isEdited(edits)} onClick={() => editPicture(id, NO_EDITS)} className={button}>
          <RotateCcw className="size-4" aria-hidden />
          {t('Undo all')}
        </button>
      </div>

      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">{t('Colors')}</h3>
          <button type="button" onClick={() => setDialog('kit')} className={button}>
            <Palette className="size-4 text-cyan" aria-hidden />
            {t('Brand kit')}
          </button>
        </div>
        <ul aria-label={t('Colors')} className="grid grid-cols-2 gap-2">
          {palette.slice(0, MAX_SWATCHES).map((swatch) => {
            const { id: swatchId, paint } = swatch
            const isFlat = typeof paint === 'string'
            const name = isFlat ? paint : t('Gradient')
            return (
              <li key={swatch.keys[0]} className="flex items-center gap-2 rounded-lg border border-line p-1.5 text-sm has-checked:border-cyan">
                <label className="grid size-7 shrink-0 cursor-pointer place-items-center pointer-coarse:size-9">
                  <input
                    type="checkbox"
                    checked={isChosen(swatch)}
                    onChange={() => toggle(swatch)}
                    aria-label={t('Select {name}', { name })}
                    className="size-4 accent-cyan"
                  />
                </label>
                <label className="relative flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <span className="h-7 w-10 shrink-0 rounded border border-line pointer-coarse:h-9" style={{ background: toCss(paint) }} />
                  <span className="truncate text-muted">{name}</span>
                  <input
                    type="color"
                    value={isFlat ? paint : '#808080'}
                    aria-label={t('Change {name}', { name })}
                    onChange={(event) => editPicture(id, recolor(edits, [swatch], event.target.value), `color ${swatch.keys[0]}`)}
                    data-swatch={swatchId}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                  />
                </label>
              </li>
            )
          })}
        </ul>
        {palette.length > MAX_SWATCHES && (
          <p className="text-sm text-muted">{t('Only the {n} largest colors are shown.', { n: MAX_SWATCHES })}</p>
        )}
      </div>

      <div className="flex flex-col gap-2.5">
        <h3 className="text-sm font-semibold">{t('Make more from this picture')}</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDialog('sheet')} className={button}>
            <SquareSplitHorizontal className="size-4 text-cyan" aria-hidden />
            {t('Split into a set')}
          </button>
          <button type="button" onClick={() => setDialog('pattern')} className={button}>
            <LayoutGrid className="size-4 text-cyan" aria-hidden />
            {t('Seamless pattern')}
          </button>
        </div>
      </div>
      <p className="text-sm text-muted">
        {t('When you change the vector output, the picture is traced again and removed shapes can come back.')}
      </p>

      {dialog === 'kit' && (
        <BrandKitDialog
          codeColors={kitColors}
          onApply={(kit) => editPicture(id, applyPalette(parts, edits, kit.colors))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'sheet' && <SheetDialog picture={picture} onClose={() => setDialog(null)} />}
      {dialog === 'pattern' && <PatternDialog picture={picture} onClose={() => setDialog(null)} />}
    </section>
  )
}
