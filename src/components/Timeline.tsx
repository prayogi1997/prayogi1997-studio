import { Maximize, Minus, Play, Plus, Repeat, SkipBack, SkipForward } from 'lucide-react'
import { DURATIONS, formatTime } from '../lib/video'
import { useStudioStore } from '../store/useStudioStore'

const iconButton =
  'grid size-9 shrink-0 place-items-center rounded-lg transition-colors enabled:hover:bg-raised disabled:cursor-not-allowed disabled:opacity-45'

/** Seconds between numbered ticks, and small ticks per second. */
function getScale(duration: number) {
  if (duration <= 10) return { major: 1, perSecond: 5 }
  if (duration <= 30) return { major: 5, perSecond: 2 }
  return { major: 10, perSecond: 1 }
}

function Ruler({ duration }: { duration: number }) {
  const { major, perSecond } = getScale(duration)
  return (
    <div className="absolute inset-x-0 top-0 h-7" aria-hidden>
      {Array.from({ length: duration * perSecond + 1 }, (_, i) => {
        const second = i / perSecond
        const isMajor = second % major === 0
        const last = second === duration
        return (
          <div
            key={i}
            className={`absolute bottom-0 w-px ${isMajor ? 'h-2.5 bg-muted' : 'h-1.5 bg-line'}`}
            style={{ left: `${(second / duration) * 100}%` }}
          >
            {isMajor && (
              <span
                className={`absolute bottom-full pb-1 text-[13px] leading-none text-muted tabular-nums ${
                  second === 0 ? 'left-0' : last ? 'right-0' : 'left-1/2 -translate-x-1/2'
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
}

export function Timeline() {
  const { duration, fps } = useStudioStore((s) => s.settings)
  const update = useStudioStore((s) => s.updateSettings)

  const index = DURATIONS.indexOf(duration)
  const shorter = DURATIONS[index - 1]
  const longer = DURATIONS[index + 1]
  const unavailable = 'Playback is not available yet'

  return (
    <section
      aria-label="Timeline controls"
      className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-4 border-t border-line bg-panel px-4 py-4 sm:px-5"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled
          aria-label="Play"
          title={unavailable}
          className="grid size-14 shrink-0 place-items-center rounded-xl bg-raised transition-colors enabled:hover:bg-line disabled:cursor-not-allowed disabled:text-muted"
        >
          <Play className="size-6 fill-current" aria-hidden />
        </button>
        <div>
          <div className="-ml-2 flex">
            <button type="button" disabled aria-label="Go to start" title={unavailable} className={iconButton}>
              <SkipBack className="size-4 fill-current" aria-hidden />
            </button>
            <button type="button" disabled aria-label="Go to end" title={unavailable} className={iconButton}>
              <SkipForward className="size-4 fill-current" aria-hidden />
            </button>
            <button type="button" disabled aria-label="Loop" title={unavailable} className={iconButton}>
              <Repeat className="size-4" aria-hidden />
            </button>
          </div>
          <p data-testid="time" className="text-[15px] leading-5 whitespace-nowrap tabular-nums">
            {formatTime(0)} / {formatTime(duration)}
          </p>
        </div>
      </div>

      <div className="relative order-last h-14 w-full lg:order-none lg:w-auto lg:flex-1">
        <Ruler duration={duration} />
        <div
          className="absolute inset-x-0 bottom-0 h-5 rounded border border-violet/60 bg-linear-to-r from-cyan/35 to-violet/45"
          aria-hidden
        />
        {/* Playhead */}
        <div className="absolute -bottom-1 left-0 h-9 w-0.5 -translate-x-px bg-playhead" aria-hidden>
          <span className="absolute -top-1 -left-1 size-2.5 rounded-xs bg-playhead" />
        </div>
        <input
          type="range"
          disabled
          aria-label="Timeline"
          min={0}
          max={duration}
          value={0}
          readOnly
          className="absolute inset-0 size-full opacity-0"
        />
      </div>

      <div className="ml-auto flex items-center gap-3 lg:ml-0">
        <span className="hidden text-sm whitespace-nowrap text-muted tabular-nums sm:inline">
          {duration * fps} frames
        </span>
        <div
          role="group"
          aria-label="Duration"
          className="flex items-center rounded-lg border border-line"
        >
          <button
            type="button"
            className={iconButton}
            aria-label="Shorter duration"
            disabled={shorter === undefined}
            onClick={() => shorter !== undefined && update({ duration: shorter })}
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <output
            data-testid="duration"
            className="w-12 text-center text-[15px] font-semibold tabular-nums"
          >
            {formatTime(duration)}
          </output>
          <button
            type="button"
            className={iconButton}
            aria-label="Longer duration"
            disabled={longer === undefined}
            onClick={() => longer !== undefined && update({ duration: longer })}
          >
            <Plus className="size-4" aria-hidden />
          </button>
        </div>
        <button
          type="button"
          disabled
          aria-label="Full screen"
          title="Full screen is not available yet"
          className={iconButton}
        >
          <Maximize className="size-[18px]" aria-hidden />
        </button>
      </div>
    </section>
  )
}
