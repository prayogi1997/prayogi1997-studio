import { create } from 'zustand'
import { buildPreviewDocument } from '../lib/previewDocument'
import type { RenderJob } from '../lib/renderJob'
import { useStudioStore } from './useStudioStore'

const POLL_MS = 500

interface RenderState {
  job: RenderJob | null
  /** The render service could not be reached, or refused the request. */
  requestError: string | null
}

export const useRenderStore = create<RenderState>()(() => ({ job: null, requestError: null }))

export const isRendering = ({ job }: RenderState) =>
  job?.status === 'rendering' || job?.status === 'finishing'

let pollTimer: ReturnType<typeof setTimeout> | undefined

async function request(init?: RequestInit) {
  clearTimeout(pollTimer)
  try {
    const response = await fetch('/api/render', init)
    const body = await response.json()
    if (!response.ok) throw new Error(body.message)
    useRenderStore.setState({ job: body, requestError: null })
  } catch (error) {
    const isOffline = error instanceof TypeError || error instanceof SyntaxError
    useRenderStore.setState({
      requestError: isOffline
        ? 'The render service is not running. Open the app again with "Mulai Aplikasi", then try again.'
        : (error as Error).message,
    })
  }
  clearTimeout(pollTimer)
  if (isRendering(useRenderStore.getState())) pollTimer = setTimeout(request, POLL_MS)
}

/** Picks up a render that was already running before the page was reloaded. */
export const loadRender = () => request()

export function startRender() {
  const { code, settings } = useStudioStore.getState()
  return request({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html: buildPreviewDocument(code), settings }),
  })
}

export const cancelRender = () => request({ method: 'DELETE' })
