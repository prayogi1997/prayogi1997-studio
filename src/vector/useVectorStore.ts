import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { applyEdits, type Edits, isEdited, NO_EDITS } from './edits'
import { exportVector } from './exportVector'
import { countPaints, isSameTrace } from './shapes'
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
  /** The traced picture without edits. */
  before?: string
  edits: Edits
  /** Earlier edits, for undoing. */
  past: Edits[]
  error?: string
}

interface VectorState {
  pictures: Picture[]
  selectedId: string | null
  options: VectorOptions
  /** While a picture is edited, a click on it selects shapes. */
  isEditing: boolean
  /** Numbers of the selected shapes. */
  chosen: number[]
  /** Put PNG and JPG files in a ZIP, too. */
  withPictures: boolean
}

export const useVectorStore = create<VectorState>()(
  persist((): VectorState => ({ pictures: [], selectedId: null, options: DEFAULT_OPTIONS, isEditing: false, chosen: [], withPictures: false }), {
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

function release({ traced, outline, before }: Picture) {
  if (before && before !== traced) URL.revokeObjectURL(before)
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
        const traced = 'result' in data ? svgUrl(data.result.svg) : undefined
        update(
          data.id,
          'result' in data
            ? {
                status: 'done',
                result: data.result,
                traced,
                before: traced,
                outline: svgUrl(toOutline(data.result.svg)),
                error: undefined,
              }
            : {
                status: 'failed',
                error: data.error,
                result: undefined,
                traced: undefined,
                before: undefined,
                outline: undefined,
              },
        )
        if ('result' in data) {
          // Another trace has other shapes. Colors that it still uses keep their new ones.
          const { edits } = picture
          const isSame = isSameTrace(data.result.parts, picture.result?.parts ?? [])
          const flat = Object.entries(edits.colors).filter(([key]) => key.startsWith('#'))
          const kept = isSame ? edits : { ...NO_EDITS, colors: Object.fromEntries(flat) }
          update(data.id, { edits: kept, past: [] })
          if (picture.id === getState().selectedId) setState({ chosen: [] })
          if (isEdited(kept)) exportEdits(data.id)
        }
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
        edits: NO_EDITS,
        past: [],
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
    chosen: [],
  })
  URL.revokeObjectURL(picture.original)
  release(picture)
  traceNext()
}

export const selectPicture = (selectedId: string) => setState({ selectedId, chosen: [] })
export const chooseShapes = (chosen: number[]) => setState({ chosen })
export const setEditing = (isEditing: boolean) => setState({ isEditing, chosen: [] })

/** Writes the files again, with the edits. */
function exportEdits(id: string) {
  const picture = getState().pictures.find((other) => other.id === id)
  if (!picture?.result) return
  const { result, edits, before, traced, outline } = picture
  const { parts, picture: size } = result
  const shapes = applyEdits(parts, edits)
  const color = size.background
  const background = color && shapes.length ? (edits.colors[color] ?? color) : null
  const file = exportVector(shapes, { ...size, background }, getState().options.artboard)
  if (traced && traced !== before) URL.revokeObjectURL(traced)
  if (outline) URL.revokeObjectURL(outline)
  update(id, {
    result: { ...result, ...file, ...countPaints(shapes) },
    traced: svgUrl(file.svg),
    outline: svgUrl(toOutline(file.svg)),
  })
}

const exportTimers = new Map<string, ReturnType<typeof setTimeout>>()
function exportSoon(id: string) {
  clearTimeout(exportTimers.get(id))
  exportTimers.set(id, setTimeout(exportEdits, 80, id))
}

let lastChange = { what: '', at: 0 }

/** `what`: dragging in the color picker makes many changes, which are undone together. */
export function editPicture(id: string, edits: Edits, what = '') {
  const picture = getState().pictures.find((other) => other.id === id)
  if (!picture) return
  const isSame = what !== '' && what === lastChange.what && Date.now() - lastChange.at < 1000
  lastChange = { what, at: Date.now() }
  update(id, { edits, past: isSame ? picture.past : [...picture.past, picture.edits] })
  exportSoon(id)
}

export function undoEdit(id: string) {
  const picture = getState().pictures.find((other) => other.id === id)
  const edits = picture?.past.at(-1)
  if (!edits) return
  lastChange = { what: '', at: 0 }
  update(id, { edits, past: picture!.past.slice(0, -1) })
  exportSoon(id)
}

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
