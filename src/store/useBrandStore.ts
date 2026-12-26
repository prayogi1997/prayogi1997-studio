import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { type BrandKit, readKit } from '../lib/brand'

interface BrandState {
  kits: BrandKit[]
  /** The kit whose colors and fonts come first in the quick edits. */
  chosenId: string | null
  /** Adds a kit, or replaces the one with the same id. */
  save: (kit: BrandKit) => void
  remove: (id: string) => void
  choose: (id: string) => void
}

export const useBrandStore = create<BrandState>()(
  persist(
    (set) => ({
      kits: [],
      chosenId: null,
      save: (kit) =>
        set(({ kits }) => ({
          kits: kits.some(({ id }) => id === kit.id)
            ? kits.map((other) => (other.id === kit.id ? kit : other))
            : [...kits, kit],
          chosenId: kit.id,
        })),
      remove: (id) =>
        set(({ kits, chosenId }) => {
          const rest = kits.filter((kit) => kit.id !== id)
          return { kits: rest, chosenId: chosenId === id ? (rest[0]?.id ?? null) : chosenId }
        }),
      choose: (chosenId) => set({ chosenId }),
    }),
    {
      name: 'brand-kits',
      merge: (saved, current) => {
        const { kits, chosenId = null } = (saved ?? {}) as Partial<BrandState>
        const known = Array.isArray(kits) ? kits.map(readKit).filter((kit) => kit !== undefined) : []
        return { ...current, chosenId, kits: known }
      },
    },
  ),
)

export const useChosenKit = () =>
  useBrandStore(({ kits, chosenId }) => kits.find(({ id }) => id === chosenId))
