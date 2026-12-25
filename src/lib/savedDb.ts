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

// IndexedDB instead of localStorage: pages with embedded images can be many megabytes.
const STORE = 'projects'

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('html-to-video-motion', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode)
      const request = action(transaction.objectStore(STORE))
      // Only a completed transaction is really on disk.
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export const listProjects = () =>
  run<SavedProject[]>('readonly', (store) => store.getAll()).then((projects) =>
    projects.sort((a, b) => b.savedAt - a.savedAt),
  )
export const putProject = (project: SavedProject) => run('readwrite', (store) => store.put(project))
/** Skipped if the project was deleted or saved again in the meantime. */
export async function addImage(project: SavedProject, image: string) {
  const stored = (await listProjects()).find((p) => p.id === project.id)
  if (stored?.savedAt === project.savedAt) await putProject({ ...project, image })
}
export const deleteProject = (id: string) => run('readwrite', (store) => store.delete(id))
