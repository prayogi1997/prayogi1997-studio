export interface Color {
  /** #rrggbb */
  hex: string
  /** As written in the code, such as "0.5" or "50%". Empty when there is none. */
  alpha: string
}

/** Names that people really use. Others stay as they are. */
const NAMES: Record<string, string> = {
  ...{ black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff' },
  ...{ yellow: '#ffff00', orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', gray: '#808080' },
  ...{ grey: '#808080', silver: '#c0c0c0', brown: '#a52a2a', cyan: '#00ffff', aqua: '#00ffff' },
  ...{ magenta: '#ff00ff', fuchsia: '#ff00ff', lime: '#00ff00', navy: '#000080', teal: '#008080' },
  ...{ maroon: '#800000', olive: '#808000', gold: '#ffd700', tomato: '#ff6347', coral: '#ff7f50' },
  ...{ salmon: '#fa8072', crimson: '#dc143c', indigo: '#4b0082', violet: '#ee82ee', beige: '#f5f5dc' },
  ...{ ivory: '#fffff0', khaki: '#f0e68c', skyblue: '#87ceeb', steelblue: '#4682b4', hotpink: '#ff69b4' },
  ...{ royalblue: '#4169e1', dodgerblue: '#1e90ff', deepskyblue: '#00bfff', orangered: '#ff4500' },
  ...{ whitesmoke: '#f5f5f5', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9' },
  ...{ dimgray: '#696969', slateblue: '#6a5acd', seagreen: '#2e8b57', forestgreen: '#228b22' },
}

const byte = (value: number) =>
  Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, '0')
const toHex = (channels: number[]) => `#${channels.map(byte).join('')}`

function fromHsl(hue: number, saturation: number, lightness: number) {
  const a = saturation * Math.min(lightness, 1 - lightness)
  return [0, 8, 4].map((n) => {
    const k = (((n + hue / 30) % 12) + 12) % 12
    return 255 * (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  })
}

/** Undefined for anything that is not one fixed color. */
export function parseColor(text: string): Color | undefined {
  const value = text.trim().toLowerCase()
  const digits = value.match(/^#([0-9a-f]{3,8})$/)?.[1]
  if (digits) {
    if (digits.length === 5 || digits.length === 7) return
    const long = digits.length < 6 ? digits.replace(/./g, '$&$&') : digits
    return { hex: `#${long.slice(0, 6)}`, alpha: long.slice(6) }
  }
  const [, kind, inner] = value.match(/^(rgb|hsl)a?\(([^()]*)\)$/) ?? []
  if (kind) {
    const parts = inner.trim().split(/\s*[,/]\s*|\s+/)
    if (parts.length < 3 || parts.length > 4) return
    if (!parts.every((part) => /^[-+]?[\d.]+(%|deg)?$/.test(part))) return
    const numbers = parts.slice(0, 3).map(parseFloat)
    const channels =
      kind === 'hsl'
        ? fromHsl(numbers[0], numbers[1] / 100, numbers[2] / 100)
        : numbers.map((n, i) => (parts[i].endsWith('%') ? n * 2.55 : n))
    return { hex: toHex(channels), alpha: parts[3] ?? '' }
  }
  if (Object.hasOwn(NAMES, value)) return { hex: NAMES[value], alpha: '' }
}

/** Writes a new color the way the old one was written, with the same transparency. */
export function writeColor(old: string, hex: string) {
  const { alpha } = parseColor(old)!
  if (!alpha) return hex
  if (old.trim().startsWith('#')) return hex + alpha
  return `rgba(${toChannels(hex).join(', ')}, ${alpha})`
}

export const toChannels = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))

/** 0 is black and 1 is white, as the eye sees it. */
export function getLightness(hex: string) {
  const [r, g, b] = toChannels(hex)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Black, white and grays. */
export function isNeutral(hex: string) {
  const channels = toChannels(hex)
  return Math.max(...channels) - Math.min(...channels) < 20
}

/** The kind of color of `hex`, made as light as `lightness`. */
export function withLightness(hex: string, lightness: number) {
  const now = getLightness(hex)
  const [end, share] =
    lightness < now ? [0, 1 - lightness / now] : [255, (lightness - now) / (1 - now || 1)]
  return toHex(toChannels(hex).map((channel) => channel + (end - channel) * share))
}
