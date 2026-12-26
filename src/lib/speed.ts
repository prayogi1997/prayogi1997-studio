/** The speed is a comment in the code, so it stays with the code wherever that goes. */
export interface Speed {
  speed: number
  /** Length in seconds that the animation was made for. */
  length: number
}

export const SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const
const LINE =
  /^[ \t]*(?:\/\/|<!--)[ \t]*KECEPATAN:[ \t]*([\d.,]+)x?(?:[ \t]*\(durasi asli ([\d.]+) detik\))?[ \t]*(?:-->)?[ \t]*(?:\r?\n|$)/m

/** Undefined at the normal speed. */
export function readSpeed(code: string): Speed | undefined {
  const [, speed, length] = code.match(LINE) ?? []
  const value = Number(speed?.replace(',', '.'))
  if (!(value >= 0.1 && value <= 10) || value === 1) return
  return { speed: value, length: Number(length) || 0 }
}

/** `duration` is used as the length when the code does not have one yet. */
export function writeSpeed(code: string, isScript: boolean, speed: number, duration: number) {
  const length = readSpeed(code)?.length || duration
  const rest = code.replace(LINE, '')
  if (speed === 1) return rest
  const text = `KECEPATAN: ${speed} (durasi asli ${length} detik)`
  return `${isScript ? `// ${text}` : `<!-- ${text} -->`}\n${rest}`
}
