import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_OPTIONS, type VectorOptions } from './options'
import { HAS_OFFSCREEN_CANVAS, readPixels } from './readPixels'
import type { TraceRequest, TraceResponse, TraceResult } from './worker'

export interface Picture {
  id: string
  /** File name without its extension. */
  name: string
  file: File
  /** Address of the original picture. */
  original: string
  status: 'waiting' | 'tracing' | 'done' | 'failed'
  result?: TraceResult
  /** Addresses of the traced picture and its outlines, for showing on the page. */
  traced?: string
  outline?: string
  error?: string
}

interface VectorState {
  pictures: Picture[]
  selectedId: string | null
  options: VectorOptions
}

export const useVectorStore = create<VectorState>()(
  persist((): VectorState => ({ pictures: [], selectedId: null, options: DEFAULT_OPTIONS }), {
    name: 'image-to-vector',
    partialize: ({ options }) => ({ options }) as VectorState,
    merge: (saved, current) => ({
      ...current,
      options: { ...current.options, ...(saved as Partial<VectorState> | undefined)?.options },
    }),
  }),
)

const { getState, setState } = useVectorStore

const svgUrl = (svg: string) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
const toOutline = (svg: string) =>
  svg
    .replace(/ fill="[^"]*"/g, '')
    .replace('>', '><style>path{fill:none;stroke:#ff5a5f;vector-effect:non-scaling-stroke}</style>')

function release({ traced, outline }: Picture) {
  if (traced) URL.revokeObjectURL(traced)
  if (outline) URL.revokeObjectURL(outline)
}

function update(id: string, patch: Partial<Picture>) {
  setState(({ pictures }) => ({
    pictures: pictures.map((picture) => (picture.id === id ? { ...picture, ...patch } : picture)),
  }))
}

/**
 * More pixels cost time without making better curves. Phones and tablets have less memory, and
 * the system closes pages that use too much of it.
 */
const MAX_SIDE = matchMedia('(pointer: coarse)').matches ? 1400 : 2048

// One picture at a time. Tracing happens in a worker, so the page stays responsive.
let worker: Worker | undefined

function traceNext() {
  const { pictures, options } = getState()
  if (pictures.some(({ status }) => status === 'tracing')) return
  const next = pictures.find(({ status }) => status === 'waiting')
  if (!next) return
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<TraceResponse>) => {
      const picture = getState().pictures.find(({ id }) => id === data.id)
      if (picture) {
        release(picture)
        update(
          data.id,
          'result' in data
            ? {
                status: 'done',
                result: data.result,
                traced: svgUrl(data.result.svg),
                outline: svgUrl(toOutline(data.result.svg)),
                error: undefined,
              }
            : {
                status: 'failed',
                error: data.error,
                result: undefined,
                traced: undefined,
                outline: undefined,
              },
        )
      }
      traceNext()
    }
    worker.onerror = () => {
      const current = getState().pictures.find(({ status }) => status === 'tracing')
      stopWorker()
      if (current) update(current.id, { status: 'failed', error: 'This picture could not be traced.' })
      traceNext()
    }
  }
  update(next.id, { status: 'tracing' })
  const send = (picture: Blob | ImageData) =>
    target.postMessage({ id: next.id, picture, maxSide: MAX_SIDE, options } satisfies TraceRequest)
  const target = worker
  if (HAS_OFFSCREEN_CANVAS) return send(next.file)
  readPixels(next.file, MAX_SIDE).then(
    // The worker may have been stopped in the meantime. Then this picture is traced again.
    (pixels) => target === worker && send(pixels),
    (error: Error) => {
      if (target !== worker) return
      update(next.id, { status: 'failed', error: error.message })
      traceNext()
    },
  )
}

function stopWorker() {
  worker?.terminate()
  worker = undefined
}

export function addFiles(files: Iterable<File>) {
  const added = [...files]
    .filter((file) => file.type.startsWith('image/'))
    .map(
      (file): Picture => ({
        id: crypto.randomUUID(),
        name: file.name.replace(/\.[^.]+$/, '') || 'picture',
        file,
        original: URL.createObjectURL(file),
        status: 'waiting',
      }),
    )
  if (added.length === 0) return false
  setState(({ pictures, selectedId }) => ({
    pictures: [...pictures, ...added],
    selectedId: selectedId ?? added[0].id,
  }))
  traceNext()
  return true
}

export function removePicture(id: string) {
  const { pictures, selectedId } = getState()
  const index = pictures.findIndex((picture) => picture.id === id)
  const picture = pictures[index]
  const rest = pictures.filter((other) => other !== picture)
  const neighbour = rest[Math.min(index, rest.length - 1)]
  if (picture.status === 'tracing') stopWorker()
  setState({
    pictures: rest,
    selectedId: selectedId === id ? (neighbour?.id ?? null) : selectedId,
  })
  URL.revokeObjectURL(picture.original)
  release(picture)
  traceNext()
}

export const selectPicture = (selectedId: string) => setState({ selectedId })

let timer: ReturnType<typeof setTimeout> | undefined

/** Traces everything again. The old results stay visible until the new ones are ready. */
export function updateOptions(patch: Partial<VectorOptions>) {
  stopWorker()
  setState(({ options, pictures }) => ({
    options: { ...options, ...patch },
    pictures: pictures.map((picture) => ({ ...picture, status: 'waiting' })),
  }))
  // Dragging in the color picker changes the options many times a second.
  clearTimeout(timer)
  timer = setTimeout(traceNext, 250)
}
