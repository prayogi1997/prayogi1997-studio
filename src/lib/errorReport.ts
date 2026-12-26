import { t } from './i18n'
import { isDrawScript } from './previewDocument'
import { getDimensions, type VideoSettings } from './video'

export interface CodeError {
  message: string
  /** Line in the editor. The first is 1. */
  line?: number
}

/** Everything Claude needs to repair the code, ready to paste. */
export function describeError({ message, line }: CodeError, code: string, settings: VideoSettings) {
  const { width, height } = getDimensions('1080p', settings.aspectRatio)
  // Longer than any row of backticks in the code, so the block does not end early.
  const longest = Math.max(2, ...[...code.matchAll(/`+/g)].map(([ticks]) => ticks.length))
  const fence = '`'.repeat(longest + 1)
  const where = line ? `${t('Line {line}', { line })}: ${code.split('\n')[line - 1]?.trim().slice(0, 300)}\n` : ''
  return `${t('My animation code gives an error. Please repair it and send me the complete code.')}

Error: ${message}
${where}${t('Page: {width} × {height}, {fps} FPS, {duration} seconds.', {
    ...{ width, height, fps: settings.fps, duration: settings.duration },
  })}
${t('The code must be a complete HTML page, or a function draw(svg, width, height, frame, progress) or draw(ctx, time, w, h). No files from the internet.')}

${fence}${isDrawScript(code) ? 'js' : 'html'}
${code}
${fence}
`
}
