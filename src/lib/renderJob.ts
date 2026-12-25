import type { VideoSettings } from './video'

export interface RenderRequest {
  /** Complete page from buildPreviewDocument(). */
  html: string
  settings: VideoSettings
  /** Shown in the queue and used for the file name. */
  name?: string
}

/** One video in the render queue, as reported by /api/render. */
export interface RenderJob {
  id: string
  name?: string
  status: 'queued' | 'rendering' | 'finishing' | 'done' | 'failed'
  framesDone: number
  framesTotal: number
  /** Seconds since the render started. 0 while it waits. */
  elapsed: number
  settings: VideoSettings
  fileName: string
  fileSize?: number
  /** Address of the finished video, when it was made on this device. */
  url?: string
  /** Why the render failed. */
  error?: string
  /** First error thrown by the user's code. The video may still be fine. */
  codeError?: string
}
