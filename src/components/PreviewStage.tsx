import { useEffect, useRef, useState } from 'react'
import { PREVIEW_ERROR } from '../lib/previewDocument'

interface PreviewStageProps {
  html: string
  /** Page size in CSS pixels. The stage scales it to fit its container. */
  width: number
  height: number
  transparent: boolean
  onError: (message: string) => void
}

/** Runs the user's page in a sandbox that cannot reach this app or its storage. */
export function PreviewStage({ html, width, height, transparent, onError }: PreviewStageProps) {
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
    function handleMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return
      if (event.data?.type === PREVIEW_ERROR) onError(String(event.data.message))
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onError])

  return (
    <div ref={boxRef} className="absolute inset-0">
      <iframe
        ref={frameRef}
        title="Animation preview"
        sandbox="allow-scripts"
        srcDoc={html}
        tabIndex={-1}
        className={`pointer-events-none absolute top-0 left-0 max-w-none origin-top-left border-0 ${transparent ? '' : 'bg-white'}`}
        // Browsers paint a frame opaque when its color scheme differs from its page.
        style={{ width, height, transform: `scale(${scale})`, colorScheme: 'light' }}
      />
    </div>
  )
}
