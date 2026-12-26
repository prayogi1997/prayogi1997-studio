import { create } from 'zustand'

type SourceTab = 'quick' | 'layers' | 'code'

/** Which part of the code panel is open. Templates open with the quick edits. */
export const useSourceTab = create<{ tab: SourceTab }>()(() => ({ tab: 'code' }))
export const setSourceTab = (tab: SourceTab) => useSourceTab.setState({ tab })
