import { RectangleHorizontal, RectangleVertical } from 'lucide-react'
import type { ReactNode } from 'react'
import { useStudioStore } from '../store/useStudioStore'
import { DurationField } from './DurationField'
import { Segmented } from './Segmented'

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
      <span className="text-sm text-muted">{label}</span>
      {children}
    </div>
  )
}

export function SettingsPanel() {
  const settings = useStudioStore((s) => s.settings)
  const update = useStudioStore((s) => s.updateSettings)

  return (
    <section
      aria-labelledby="video-output"
      className="grid shrink-0 grid-cols-[4fr_5fr] gap-x-5 gap-y-3 border-t border-line px-4 pt-3 pb-4"
    >
      <h2 id="video-output" className="col-span-2 text-base font-semibold">
        Video output
      </h2>
      <Field label="Duration" className="col-span-2">
        <DurationField
          value={settings.duration}
          onChange={(duration) => update({ duration })}
        />
      </Field>
      <Field label="Aspect ratio" className="row-span-2">
        <Segmented
          label="Aspect ratio"
          variant="cards"
          options={ASPECT_RATIOS}
          value={settings.aspectRatio}
          onChange={(aspectRatio) => update({ aspectRatio })}
        />
      </Field>
      <Field label="Resolution">
        <Segmented
          label="Resolution"
          options={RESOLUTIONS}
          value={settings.resolution}
          onChange={(resolution) => update({ resolution })}
        />
      </Field>
      <Field label="Background">
        <Segmented
          label="Background"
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
          label="Video format"
          options={FORMATS}
          value={settings.format}
          onChange={(format) => update({ format })}
        />
      </Field>
      <Field
        label={
          settings.background === 'transparent'
            ? 'Film grain (solid background only)'
            : 'Film grain (smooths gradients, only in the rendered video)'
        }
        className="col-span-2"
      >
        <Segmented
          label="Film grain"
          options={GRAINS}
          value={settings.grain}
          disabled={settings.background === 'transparent'}
          onChange={(grain) => update({ grain })}
        />
      </Field>
    </section>
  )
}
