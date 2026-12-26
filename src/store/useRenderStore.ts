import { create } from 'zustand'
import { buildPreviewDocument } from '../lib/previewDocument'
import type { RenderJob, RenderRequest } from '../lib/renderJob'
import type { VideoSettings } from '../lib/video'
import { IS_WEBSITE } from '../lib/website'
import { getVideoName, useStudioStore } from './useStudioStore'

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

export const downloadUrl = ({ id, url }: RenderJob) => url ?? `/api/render/file/${id}`

/** Starts the download of a finished video. */
export function downloadVideo(job: RenderJob) {
  const link = document.createElement('a')
  link.href = downloadUrl(job)
  link.download = job.fileName
  link.click()
}

/** The website has no render service. It renders on the device, and loads that code when needed. */
let deviceQueue: Promise<typeof import('../mobile/deviceQueue')> | undefined
function openDeviceQueue() {
  deviceQueue ??= import('../mobile/deviceQueue').then((queue) => {
    queue.onQueueChange((jobs) => useRenderStore.setState({ jobs, requestError: null }))
    return queue
  })
  deviceQueue.catch(() => {
    deviceQueue = undefined
    useRenderStore.setState({
      requestError: 'The renderer could not be loaded. Check the connection and try again.',
    })
  })
  return deviceQueue
}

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
export const loadRender = async () => IS_WEBSITE || request()

interface QueueItem extends Pick<RenderRequest, 'name'> {
  code: string
  settings: VideoSettings
}

/** Resolves to false if the video could not be added. */
export async function queueRender({ code, settings, name }: QueueItem) {
  if (IS_WEBSITE) {
    return openDeviceQueue().then(
      (queue) => {
        queue.addToQueue({ code, settings, name })
        return true
      },
      () => false,
    )
  }
  const body: RenderRequest = { html: buildPreviewDocument(code), settings, name }
  return request('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function startRender() {
  const { code, settings } = useStudioStore.getState()
  return queueRender({ code, settings, name: getVideoName() })
}

/** Cancels a waiting or running render, or deletes a finished video. */
export const removeRender = async ({ id }: RenderJob) =>
  IS_WEBSITE
    ? (await openDeviceQueue()).removeFromQueue(id)
    : request(`/${id}`, { method: 'DELETE' })
