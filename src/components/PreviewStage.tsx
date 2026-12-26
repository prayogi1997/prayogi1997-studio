import { useEffect, useRef, useState } from 'react'
import { usePlaybackStore } from '../store/usePlaybackStore'
import { t } from '../lib/i18n'

interface PreviewStageProps {
  html: string
  /** Page size in CSS pixels. The stage scales it to fit its container. */
  width: number
  height: number
  fps: number
  duration: number
  transparent: boolean
  /** Color behind the page. White when not given. */
  backdrop?: string
  /** `lines` are lines of `html`, the most exact one first. */
  onError: (message: string, lines: number[]) => void
  /** The page cannot go back in time and has to be loaded again. */
  onRestart: () => void
}

/** Runs the user's page in a sandbox that cannot reach this app or its storage. */
export function PreviewStage({
  html,
  width,
  height,
  fps,
  duration,
  transparent,
  backdrop = '#ffffff',
  onError,
  onRestart,
}: PreviewStageProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    const box = boxRef.current!
    const observer = new ResizeObserver(([entry]) => {
      // The larger ratio, so rounding never leaves a gap at an edge.
      const { width: boxWidth, height: boxHeight } = entry.contentRect
      setScale(Math.max(boxWidth / width, boxHeight / height))
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [width, height])

  useEffect(() => {
    const { setReady } = usePlaybackStore.getState()
    function handleMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return
      if (event.data?.source !== 'preview') return
      if (event.data.type === 'error') {
        const { message, lines } = event.data
        onError(String(message), Array.isArray(lines) ? lines.map(Number) : [])
      }
      if (event.data.type === 'ready') setReady(true)
      if (event.data.type === 'restart') {
        setReady(false)
        onRestart()
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onError, onRestart])

  useEffect(() => () => usePlaybackStore.getState().setReady(false), [])

  // Tell the page which frame to show.
  useEffect(() => {
    const total = duration * fps
    function sendFrame({ time, isReady }: { time: number; isReady: boolean }) {
      if (!isReady) return
      const frame = Math.min(total - 1, Math.floor(time * fps + 0.001))
      frameRef.current?.contentWindow?.postMessage({ type: 'seek', frame, fps, total }, '*')
    }
    sendFrame(usePlaybackStore.getState())
    return usePlaybackStore.subscribe(sendFrame)
  }, [fps, duration])

  return (
    <div ref={boxRef} className="absolute inset-0">
      <iframe
        ref={frameRef}
        title={t('Animation preview')}
        sandbox="allow-scripts"
        srcDoc={html}
        tabIndex={-1}
        className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left border-0"
        // Browsers paint a frame opaque when its color scheme differs from its page.
        style={{
          ...{ width, height, transform: `scale(${scale})`, colorScheme: 'light' },
          backgroundColor: transparent ? undefined : backdrop,
        }}
      />
    </div>
  )
}
