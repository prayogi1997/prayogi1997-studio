import { indexedStore } from './indexedStore'
import type { VideoSettings } from './video'

export interface SavedProject {
  id: string
  name: string
  code: string
  settings: VideoSettings
  savedAt: number
  /** A still from the middle of the video, as a data: address. */
  image?: string
}

const store = indexedStore<SavedProject>('html-to-video-motion', 'projects')

export const listProjects = async () =>
  (await store.list()).sort((a, b) => b.savedAt - a.savedAt)
export const putProject = store.put
/** Skipped if the project was deleted or saved again in the meantime. */
export async function addImage(project: SavedProject, image: string) {
  const stored = (await listProjects()).find((p) => p.id === project.id)
  if (stored?.savedAt === project.savedAt) await putProject({ ...project, image })
}
export const deleteProject = store.remove
