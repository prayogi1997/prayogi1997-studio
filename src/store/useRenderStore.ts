import { create } from 'zustand'
import { buildPreviewDocument } from '../lib/previewDocument'
import type { RenderJob, RenderRequest } from '../lib/renderJob'
import type { VideoSettings } from '../lib/video'
import { useStudioStore } from './useStudioStore'

const POLL_MS = 500

interface RenderState {
  /** Oldest first. */
  jobs: RenderJob[]
  /** The render service could not be reached, or refused the request. */
  requestError: string | null
}

export const useRenderStore = create<RenderState>()(() => ({ jobs: [], requestError: null }))

export const isFinished = ({ status }: RenderJob) => status === 'done' || status === 'failed'
export const isRendering = ({ jobs }: RenderState) => !jobs.every(isFinished)

export const downloadUrl = ({ id }: RenderJob) => `/api/render/file/${id}`

let pollTimer: ReturnType<typeof setTimeout> | undefined
let latestRequest = 0

async function request(path = '', init?: RequestInit) {
  clearTimeout(pollTimer)
  const number = ++latestRequest
  let succeeded = false
  try {
    const response = await fetch(`/api/render${path}`, init)
    const body = await response.json()
    if (!response.ok) throw new Error(body.message)
    succeeded = true
    // A slow answer must not replace a newer one.
    if (number === latestRequest) useRenderStore.setState({ jobs: body, requestError: null })
  } catch (error) {
    const isOffline = error instanceof TypeError || error instanceof SyntaxError
    useRenderStore.setState({
      requestError: isOffline
        ? 'The render service is not running. Open the app again with "Mulai Aplikasi", then try again.'
        : (error as Error).message,
    })
  }
  if (number === latestRequest) {
    clearTimeout(pollTimer)
    if (isRendering(useRenderStore.getState())) pollTimer = setTimeout(request, POLL_MS)
  }
  return succeeded
}

/** Picks up videos that were already in the queue before the page was reloaded. */
export const loadRender = () => request()

interface QueueItem extends Pick<RenderRequest, 'name'> {
  code: string
  settings: VideoSettings
}

/** Resolves to false if the video could not be added. */
export function queueRender({ code, settings, name }: QueueItem) {
  const body: RenderRequest = { html: buildPreviewDocument(code), settings, name }
  return request('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function startRender() {
  const { code, settings } = useStudioStore.getState()
  return queueRender({ code, settings })
}

/** Cancels a waiting or running render, or deletes a finished video. */
export const removeRender = ({ id }: RenderJob) => request(`/${id}`, { method: 'DELETE' })
