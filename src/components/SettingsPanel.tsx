import { ClipboardCheck, Layers2, RectangleHorizontal, RectangleVertical } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { GREEN_SCREEN } from '../lib/video'
import { IS_WEBSITE } from '../lib/website'
import { useStudioStore } from '../store/useStudioStore'
import { CheckDialog } from './CheckDialog'
import { DurationField } from './DurationField'
import { PresetField } from './PresetField'
import { Segmented } from './Segmented'
import { SizeField } from './SizeField'
import { VariationsDialog } from './VariationsDialog'
import { t, tr } from '../lib/i18n'

const ASPECT_RATIOS = [
  {
    value: '16:9',
    label: '16:9',
    icon: <RectangleHorizontal className="size-9 text-cyan" strokeWidth={1.25} aria-hidden />,
  },
  {
    value: '9:16',
    label: '9:16',
    icon: <RectangleVertical className="size-9 text-cyan" strokeWidth={1.25} aria-hidden />,
  },
] as const
const RESOLUTIONS = [
  { value: '1080p', label: '1080p' },
  { value: '4k', label: '4K UHD' },
] as const
const FRAME_RATES = [
  { value: 30, label: '30' },
  { value: 60, label: '60' },
] as const
const BACKGROUNDS = [
  { value: 'solid', label: 'Solid' },
  { value: 'transparent', label: 'Transparent' },
] as const
const BACKDROPS = [
  { value: '#ffffff', label: 'White' },
  { value: GREEN_SCREEN, label: 'Green screen' },
] as const
const FORMATS = [
  { value: 'mp4', label: 'MP4' },
  { value: 'mov', label: 'MOV' },
] as const
const GRAINS = [
  { value: 0, label: 'Off' },
  { value: 1, label: 'Light' },
  { value: 2, label: 'Medium' },
  { value: 3, label: 'Strong' },
] as const

function Field({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className="text-sm text-muted">{tr(label)}</span>
      {children}
    </div>
  )
}

const toolButton =
  'inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm transition-colors enabled:hover:bg-raised disabled:opacity-50 pointer-coarse:h-11'

export function SettingsPanel() {
  const isEmpty = useStudioStore((s) => !s.code.trim())
  const [dialog, setDialog] = useState<'check' | 'variations' | null>(null)
  const settings = useStudioStore((s) => s.settings)
  const update = useStudioStore((s) => s.updateSettings)

  return (
    <section
      aria-labelledby="video-output"
      className="grid shrink-0 grid-cols-[4fr_5fr] gap-x-5 gap-y-3 border-t border-line px-4 pt-3 pb-4"
    >
      <div className="col-span-2 flex flex-wrap items-center gap-2">
        <h2 id="video-output" className="mr-auto text-base font-semibold">
          {t('Video output')}
        </h2>
        <button type="button" disabled={isEmpty} onClick={() => setDialog('check')} className={toolButton}>
          <ClipboardCheck className="size-4 text-emerald-300" aria-hidden />
          {t('Check')}
        </button>
        <button type="button" disabled={isEmpty} onClick={() => setDialog('variations')} className={toolButton}>
          <Layers2 className="size-4 text-violet" aria-hidden />
          {t('Variations')}
        </button>
      </div>
      {dialog === 'check' && <CheckDialog onClose={() => setDialog(null)} />}
      {dialog === 'variations' && <VariationsDialog onClose={() => setDialog(null)} />}
      <Field label="Export preset" className="col-span-2">
        <PresetField />
      </Field>
      <Field label="Duration" className="col-span-2">
        <DurationField
          value={settings.duration}
          onChange={(duration) => update({ duration })}
        />
      </Field>
      <Field label="Aspect ratio" className="row-span-2">
        <Segmented
          label={t('Aspect ratio')}
          variant="cards"
          options={ASPECT_RATIOS}
          value={settings.aspectRatio}
          onChange={(aspectRatio) => update({ aspectRatio })}
        />
      </Field>
      <Field label="Resolution">
        <Segmented
          label={t('Resolution')}
          options={RESOLUTIONS}
          value={settings.resolution}
          onChange={(resolution) => update({ resolution })}
        />
      </Field>
      <Field label="Background">
        <Segmented
          label={t('Background')}
          options={BACKGROUNDS}
          value={settings.background}
          onChange={(background) => update({ background })}
        />
      </Field>
      <Field label="FPS">
        <Segmented
          label="FPS"
          options={FRAME_RATES}
          value={settings.fps}
          onChange={(fps) => update({ fps })}
        />
      </Field>
      <Field label="Video format">
        <Segmented
          label={t('Video format')}
          options={FORMATS}
          value={settings.format}
          onChange={(format) => update({ format })}
        />
      </Field>
      <Field label="File size" className="col-span-2">
        <SizeField />
      </Field>
      {IS_WEBSITE && settings.background === 'transparent' && (
        <p className="col-span-2 text-sm text-muted">
          {t('Transparent videos take longer to make and are large files.')}
        </p>
      )}
      {IS_WEBSITE && settings.background === 'solid' && (
        <Field label="Background color" className="col-span-2">
          <div className="flex gap-2">
            <div className="flex-1">
              <Segmented<string>
                label={t('Background color')}
                options={BACKDROPS}
                value={settings.backdrop ?? '#ffffff'}
                onChange={(backdrop) => update({ backdrop })}
              />
            </div>
            <input
              type="color"
              aria-label={t('Another background color')}
              value={settings.backdrop ?? '#ffffff'}
              onChange={(event) => update({ backdrop: event.target.value })}
              className="h-auto min-h-9 w-20 cursor-pointer rounded-lg border border-line bg-inset p-1"
            />
          </div>
        </Field>
      )}
      <Field
        label={
          settings.background === 'transparent'
            ? 'Film grain (solid background only)'
            : 'Film grain (smooths gradients, only in the rendered video)'
        }
        className="col-span-2"
      >
        <Segmented
          label={t('Film grain')}
          options={GRAINS}
          value={settings.grain}
          disabled={settings.background === 'transparent'}
          onChange={(grain) => update({ grain })}
        />
      </Field>
    </section>
  )
}
