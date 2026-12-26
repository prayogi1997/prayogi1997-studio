import { saveFile } from './saveFile'
import { readSettings, type VideoSettings } from './video'

const TYPE = 'prayogi1997-motion'
const MAX_BYTES = 100_000_000
export const PROJECT_FILE = '.motion.json'

interface Project {
  name: string
  code: string
  settings: Partial<VideoSettings>
}

/** One file with the code, its settings and its name. */
export function saveProjectFile({ name, code, settings }: Project) {
  const content = JSON.stringify({ type: TYPE, version: 1, name, code, settings }, null, 2)
  const fileName = name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'video'
  saveFile(content, `${fileName}${PROJECT_FILE}`, 'application/json')
}

/** Throws when the file is something else. */
export async function readProjectFile(file: File): Promise<Project> {
  if (file.size > MAX_BYTES) throw new Error('too large')
  const project = JSON.parse(await file.text())
  if (project?.type !== TYPE || typeof project.code !== 'string') throw new Error('not a project')
  return {
    name: typeof project.name === 'string' ? project.name.slice(0, 60) : '',
    code: project.code,
    settings: readSettings(project.settings),
  }
}
