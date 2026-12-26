import { Maximize, Pause, Play, Repeat, SkipBack, SkipForward } from 'lucide-react'
import { memo, useRef } from 'react'
import { usePlaybackClock } from '../hooks/usePlaybackClock'
import { formatTime } from '../lib/video'
import { togglePlay, usePlaybackStore } from '../store/usePlaybackStore'
import { useStudioStore } from '../store/useStudioStore'
import { STAGE_ID } from './PreviewPanel'
import { t } from '../lib/i18n'

const iconButton =
  'grid size-9 shrink-0 place-items-center rounded-lg transition-colors enabled:hover:bg-raised disabled:cursor-not-allowed disabled:opacity-45'

/** Seconds between numbered ticks, and how many small ticks fill that gap. */
function getScale(duration: number) {
  if (duration <= 10) return { major: 1, divisions: 5 }
  if (duration <= 30) return { major: 5, divisions: 10 }
  if (duration <= 60) return { major: 10, divisions: 10 }
  if (duration <= 120) return { major: 20, divisions: 10 }
  return { major: 60, divisions: 12 }
}

const Ruler = memo(function Ruler({ duration }: { duration: number }) {
  const { major, divisions } = getScale(duration)
  const ticks = Array.from({ length: Math.ceil((duration * divisions) / major) }, (_, i) => ({
    second: (i * major) / divisions,
    isMajor: i % divisions === 0,
  }))
  // The end is always numbered, even when it falls between two major ticks.
  ticks.push({ second: duration, isMajor: true })

  return (
    <div data-testid="ruler" className="absolute inset-x-0 top-0 h-7" aria-hidden>
      {ticks.map(({ second, isMajor }) => {
        const isEnd = second === duration
        const hasLabel = isMajor && (isEnd || second === 0 || duration - second >= major / 2)
        return (
          <div
            key={second}
            className={`absolute bottom-0 w-px ${isMajor ? 'h-2.5 bg-muted' : 'h-1.5 bg-line'}`}
            style={{ left: `${(second / duration) * 100}%` }}
          >
            {hasLabel && (
              <span
                className={`absolute bottom-full pb-1 text-[13px] leading-none text-muted tabular-nums ${
                  second === 0 ? 'left-0' : isEnd ? 'right-0' : 'left-1/2 -translate-x-1/2'
                }`}
              >
                {second}s
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
})

export function Timeline() {
  const { duration, fps } = useStudioStore((s) => s.settings)
  const isEmpty = useStudioStore((s) => !s.code.trim())
  const { time, isPlaying, loop, seek, setPlaying, toggleLoop } = usePlaybackStore()
  usePlaybackClock(duration, !isEmpty)

  const resumeAfterDrag = useRef(false)
  const totalFrames = duration * fps
  const position = Math.min(1, time / duration) * 100

  function handleDragEnd() {
    if (resumeAfterDrag.current && usePlaybackStore.getState().time < duration) setPlaying(true)
    resumeAfterDrag.current = false
  }

  return (
    <section
      aria-label={t('Timeline controls')}
      className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-4 border-t border-line bg-panel px-4 py-4 sm:px-5"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={isEmpty}
          aria-label={isPlaying ? t('Pause') : t('Play')}
          title={isPlaying ? t('Pause (Space)') : t('Play (Space)')}
          onClick={() => togglePlay(duration)}
          className="grid size-14 shrink-0 place-items-center rounded-xl bg-raised transition-colors enabled:hover:bg-line disabled:cursor-not-allowed disabled:text-muted"
        >
          {isPlaying ? (
            <Pause className="size-6 fill-current" aria-hidden />
          ) : (
            <Play className="size-6 fill-current" aria-hidden />
          )}
        </button>
        <div>
          <div className="-ml-2 flex">
            <button
              type="button"
              disabled={isEmpty}
              aria-label={t('Go to start')}
              title={t('Go to start')}
              onClick={() => seek(0)}
              className={iconButton}
            >
              <SkipBack className="size-4 fill-current" aria-hidden />
            </button>
            <button
              type="button"
              disabled={isEmpty}
              aria-label={t('Go to end')}
              title={t('Go to end')}
              onClick={() => {
                setPlaying(false)
                seek(duration)
              }}
              className={iconButton}
            >
              <SkipForward className="size-4 fill-current" aria-hidden />
            </button>
            <button
              type="button"
              disabled={isEmpty}
              aria-label={t('Loop')}
              title={t('Loop')}
              aria-pressed={loop}
              onClick={toggleLoop}
              className={`${iconButton} aria-pressed:text-cyan`}
            >
              <Repeat className="size-4" aria-hidden />
            </button>
          </div>
          <p data-testid="time" className="text-[15px] leading-5 whitespace-nowrap tabular-nums">
            {formatTime(time)} / {formatTime(duration)}
          </p>
        </div>
      </div>

      <div className="relative order-last h-14 w-full rounded has-focus-visible:outline-2 has-focus-visible:outline-offset-8 has-focus-visible:outline-cyan lg:order-none lg:w-auto lg:flex-1">
        <Ruler duration={duration} />
        <div
          className="absolute inset-x-0 bottom-0 h-5 rounded border border-violet/60 bg-linear-to-r from-cyan/35 to-violet/45"
          aria-hidden
        />
        <div
          data-testid="playhead"
          className="absolute -bottom-1 h-9 w-0.5 -translate-x-px bg-playhead"
          style={{ left: `${position}%` }}
          aria-hidden
        >
          <span className="absolute -top-1 -left-1 size-2.5 rounded-xs bg-playhead" />
        </div>
        {/* Invisible slider. It sticks out by half a thumb (8px), so the pointer meets the playhead. */}
        <input
          type="range"
          disabled={isEmpty}
          aria-label={t('Timeline')}
          aria-valuetext={t('{time} of {duration}', { time: formatTime(time), duration: formatTime(duration) })}
          min={0}
          max={totalFrames}
          value={Math.round(time * fps)}
          onChange={(event) => seek(Number(event.target.value) / fps)}
          onPointerDown={() => {
            resumeAfterDrag.current = isPlaying
            setPlaying(false)
          }}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragEnd}
          className="absolute inset-y-0 -left-2 h-full w-[calc(100%+16px)] cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
      </div>

      <div className="ml-auto flex items-center gap-3 lg:ml-0">
        <span className="hidden text-sm whitespace-nowrap text-muted tabular-nums sm:inline">
          {t('{n} frames', { n: totalFrames })}
        </span>
        <button
          type="button"
          disabled={isEmpty}
          aria-label={t('Full screen')}
          title={t('Full screen (Esc to leave)')}
          onClick={(event) => {
            // Otherwise Space would press this button again instead of playing.
            event.currentTarget.blur()
            void document.getElementById(STAGE_ID)?.requestFullscreen()
          }}
          className={iconButton}
        >
          <Maximize className="size-[18px]" aria-hidden />
        </button>
      </div>
    </section>
  )
}
