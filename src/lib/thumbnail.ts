import { takeStills } from './stills'
import type { VideoSettings } from './video'

/** A still from the middle of the video as a data: address, or undefined if that failed. */
export async function createThumbnail(code: string, settings: VideoSettings) {
  try {
    const middle = Math.floor((settings.duration * settings.fps) / 2)
    const width = settings.aspectRatio === '16:9' ? 480 : 270
    const [picture] = await takeStills(code, settings, [middle], width)
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => resolve(undefined)
      reader.readAsDataURL(picture)
    })
  } catch {
    return undefined // the gallery shows an icon instead
  }
}
