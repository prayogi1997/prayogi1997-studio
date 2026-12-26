import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { EMPTY, type Metadata } from './metadata'

/** Older ones belong to files that are long gone. */
const MAX_KEPT = 200

/** What was typed for each picture or video, by its id. */
export const useMetadataStore = create<{ items: Record<string, Metadata> }>()(
  persist(() => ({ items: {} }), { name: 'upload-metadata' }),
)

export function setMetadata(ids: string[], patch: Partial<Metadata>) {
  useMetadataStore.setState(({ items }) => {
    const next = { ...items }
    for (const id of ids) {
      const old = next[id] ?? EMPTY
      delete next[id] // so the latest come last
      next[id] = { ...old, ...patch }
    }
    return { items: Object.fromEntries(Object.entries(next).slice(-MAX_KEPT)) }
  })
}
