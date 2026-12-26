type ShowLine = (line: number) => void

let show: ShowLine | null = null
/** Asked for while the editor was still loading. */
let waiting: number | null = null

/** The editor on the page says how to show a line. Returns how to stop that. */
export function onShowLine(handler: ShowLine) {
  show = handler
  if (waiting !== null) handler(waiting)
  waiting = null
  return () => {
    if (show === handler) show = null
  }
}

/** Moves the editor to a line of the code (the first is 1) and selects it. */
export function showLine(line: number) {
  if (show) show(line)
  else waiting = line
}
