import { usePlaybackStore } from '../store/usePlaybackStore'
import { setSourceTab } from '../store/useSourceTab'
import { MAX_NAME, useStudioStore } from '../store/useStudioStore'
import { readSvg } from './readSvg'
import { writeScene } from './scene'

const SCENE_DURATION = 6

/** Opens an SVG in the video app, divided into layers. Rejects when it cannot be read. */
export async function openSvg(svg: string, name: string) {
  const scene = await readSvg(svg)
  const aspectRatio = scene.height > scene.width * 1.2 ? '9:16' : '16:9'
  useStudioStore.getState().openProject(writeScene(scene), { duration: SCENE_DURATION, aspectRatio }, name.slice(0, MAX_NAME))
  setSourceTab('layers')
  usePlaybackStore.getState().seek(0)
  usePlaybackStore.getState().setPlaying(true)
}
