import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getDifference, getTransparency, isBlank, isSmoothLoop } from '../lib/compareStills'
import { t, trError } from '../lib/i18n'
import { readStill, takeStills } from '../lib/stills'
import { getDimensions, type VideoSettings } from '../lib/video'
import { useStudioStore } from '../store/useStudioStore'
import { Dialog } from './Dialog'

const PICTURE_WIDTH = 640

type Level = 'good' | 'warning' | 'bad' | 'info'
interface Finding {
  level: Level
  text: string
}

const ICONS = {
  good: <CircleCheck className="size-5 text-emerald-300" />,
  warning: <TriangleAlert className="size-5 text-amber-300" />,
  bad: <CircleX className="size-5 text-red-400" />,
  info: <Info className="size-5 text-cyan" />,
}
const LEVEL_NAMES = () => ({ good: t('Good'), warning: t('Look at this'), bad: t('Not accepted'), info: t('Note') })

/** What the settings alone tell. */
function checkSettings({ duration, resolution, aspectRatio, fps, format, background }: VideoSettings): Finding[] {
  const { width, height } = getDimensions(resolution, aspectRatio)
  const isTransparent = background === 'transparent'
  return [
    duration >= 5 && duration <= 60
      ? { level: 'good', text: t('{n} seconds long. Stock sites take 5 to 60 seconds.', { n: duration }) }
      : { level: 'bad', text: t('{n} seconds long, but stock sites take only 5 to 60 seconds.', { n: duration }) },
    { level: 'good', text: t('{width} × {height} at {fps} FPS is accepted.', { width, height, fps }) },
    isTransparent
      ? { level: 'good', text: t('MOV made of PNG pictures keeps the transparency, and is what Shutterstock asks for.') }
      : { level: 'good', text: t('{format} is accepted.', { format: format.toUpperCase() }) },
  ]
}

interface Still {
  url: string
  label: string
}

/** The picture as a site shows it that ignores transparency: soft shadows and glows turn solid. */
async function ignoreTransparency(still: Blob) {
  const image = await readStill(still, PICTURE_WIDTH)
  for (let i = 3; i < image.data.length; i += 4) {
    if (image.data[i] === 0) image.data.fill(0, i - 3, i)
    image.data[i] = 255
  }
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return canvas.toDataURL('image/png')
}

async function checkFrames(code: string, settings: VideoSettings) {
  const total = settings.duration * settings.fps
  const at = Math.min(total - 1, 5 * settings.fps)
  const second = Math.round((at / settings.fps) * 10) / 10
  const stills = await takeStills(code, settings, [0, 1, total - 2, total - 1, at], PICTURE_WIDTH)
  const [first, next, beforeLast, last, shown] = await Promise.all(stills.map((still) => readStill(still, 240)))
  const isTransparent = settings.background === 'transparent'

  const findings: Finding[] = [
    isBlank(shown)
      ? { level: 'bad', text: t('The frame at second {n} is empty. Sites often show it as the cover.', { n: second }) }
      : { level: 'good', text: t('The frame at second {n} shows something.', { n: second }) },
    isBlank(first)
      ? { level: 'warning', text: t('The first frame is empty, so the cover may be empty too.') }
      : { level: 'good', text: t('The first frame shows something.') },
  ]
  if (isTransparent) {
    findings.push(
      getTransparency(shown) < 0.01
        ? { level: 'bad', text: t('Nothing is transparent at second {n}. The code may draw a background.', { n: second }) }
        : { level: 'good', text: t('{n}% of the frame at second {second} is transparent.', { n: Math.round(getTransparency(shown) * 100), second }) },
    )
  }
  const isStill = [next, beforeLast, last, shown].every((frame) => getDifference(first, frame) < 0.02)
  if (isStill) findings.push({ level: 'warning', text: t('Nothing seems to move.') })
  else if (isSmoothLoop(first, next, beforeLast, last)) {
    findings.push({ level: 'good', text: t('Loops smoothly: the end runs into the start.') })
  } else {
    findings.push({
      level: 'info',
      text: t('Jumps at the end when it repeats. That is fine for most videos, but leave out the keywords “loop” and “seamless”.'),
    })
  }

  const pictures: Still[] = [
    { url: URL.createObjectURL(stills[4]), label: t('Second {n}', { n: second }) },
    { url: URL.createObjectURL(stills[0]), label: t('First frame') },
    { url: URL.createObjectURL(stills[3]), label: t('Last frame') },
  ]
  if (isTransparent) {
    pictures.push({ url: await ignoreTransparency(stills[4]), label: t('If a site ignores transparency') })
  }
  return { findings, pictures }
}

export function CheckDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [{ code, settings }] = useState(useStudioStore.getState)
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkFrames>>>()
  const [error, setError] = useState('')

  useEffect(() => {
    let isOpen = true
    let made: Still[] = []
    const release = () => made.forEach(({ url }) => URL.revokeObjectURL(url))
    checkFrames(code, settings).then(
      (checked) => {
        made = checked.pictures
        if (isOpen) setResult(checked)
        else release()
      },
      (reason) => isOpen && setError(reason instanceof Error ? reason.message : String(reason)),
    )
    return () => {
      isOpen = false
      release()
    }
  }, [code, settings])

  const names = LEVEL_NAMES()
  const findings: Finding[] = [
    ...checkSettings(settings),
    ...(result?.findings ?? []),
    {
      level: 'info',
      text: t('Made with AI, also when AI only wrote the code? Shutterstock does not take it, and Adobe Stock wants it to be labeled.'),
    },
  ]
  return (
    <Dialog ref={ref} title={t('Ready to upload?')} onClose={onClose}>
      <ul aria-label={t('Results')} className="flex flex-col gap-3">
        {findings.map(({ level, text }) => (
          <li key={text} className="flex gap-3">
            <span role="img" aria-label={names[level]} className="shrink-0">
              {ICONS[level]}
            </span>
            {text}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-4 text-amber-300">
          {t('The frames could not be checked.')} {trError(error)}
        </p>
      )}
      {!result && !error && <p role="status" className="mt-4 text-muted">{t('Checking the frames…')}</p>}
      {result && (
        <ul aria-label={t('Frames')} className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
          {result.pictures.map(({ url, label }) => (
            <li key={label}>
              <img src={url} alt={label} className="checkerboard max-h-80 max-w-full rounded-lg border border-line" />
              <p className="mt-1.5 text-sm text-muted">{label}</p>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
