import type { VideoSettings } from './video'

export interface RenderRequest {
  /** Complete page from buildPreviewDocument(). */
  html: string
  settings: VideoSettings
}

/** State of the latest render, as reported by /api/render. */
export interface RenderJob {
  id: string
  status: 'rendering' | 'finishing' | 'done' | 'failed' | 'cancelled'
  framesDone: number
  framesTotal: number
  /** Seconds since the render started. */
  elapsed: number
  settings: VideoSettings
  fileName: string
  fileSize?: number
  /** Why the render failed. */
  error?: string
  /** First error thrown by the user's code. The video may still be fine. */
  codeError?: string
}
