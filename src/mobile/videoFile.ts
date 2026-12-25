import type { StreamTargetChunk } from 'mediabunny'

// Long videos do not fit in the memory of a phone, so they are written to the private storage
// that the browser gives this website. The names tell when a file was made.
const FOLDER = 'videos'
const MAX_AGE = 24 * 60 * 60 * 1000

export interface VideoFile {
  writable: WritableStream<StreamTargetChunk>
  read: () => Promise<Blob>
  remove: () => Promise<void>
}

/** Null when this browser has no such storage. */
export async function createVideoFile(): Promise<VideoFile | null> {
  try {
    const root = await navigator.storage.getDirectory()
    const folder = await root.getDirectoryHandle(FOLDER, { create: true })
    const name = `${Date.now()}-${crypto.randomUUID()}`
    const handle = await folder.getFileHandle(name, { create: true })
    return {
      writable: await handle.createWritable(),
      read: () => handle.getFile(),
      remove: () => folder.removeEntry(name).catch(() => {}),
    }
  } catch {
    return null
  }
}

/** Videos stay behind when the page is closed. Another tab may still use the newer ones. */
export async function removeOldFiles() {
  try {
    const root = await navigator.storage.getDirectory()
    const folder = await root.getDirectoryHandle(FOLDER)
    for await (const name of folder.keys()) {
      if (Date.now() - parseInt(name) > MAX_AGE) await folder.removeEntry(name)
    }
  } catch {
    // Nothing was stored yet.
  }
}
