export const COLOR_COUNTS = [4, 8, 16, 32, 64] as const
export const ARTBOARDS = ['original', 'square', 'landscape', 'portrait'] as const

export type Artboard = (typeof ARTBOARDS)[number]
export type Detail = 'low' | 'medium' | 'high'

export interface VectorOptions {
  /** The most colors the result may have. Simple pictures end up with fewer. */
  colors: number
  detail: Detail
  /** Draw smooth color changes as gradients instead of flat bands. */
  gradients: boolean
  removeBackground: boolean
  /** Also remove the background color inside shapes, as in the letter O. */
  clearHoles: boolean
  /** Turn the picture into a silhouette of this color (#rrggbb). */
  singleColor: string | null
  artboard: Artboard
}

export const DEFAULT_OPTIONS: VectorOptions = {
  colors: 16,
  detail: 'medium',
  gradients: true,
  removeBackground: false,
  clearHoles: false,
  singleColor: null,
  artboard: 'original',
}

/**
 * Adobe Stock asks for an artboard of 15 to 65 megapixels, Shutterstock for at least 4.
 * Slightly more than 15, so rounding never ends up below it.
 */
const ARTBOARD_PIXELS = 16_000_000

const RATIOS = { square: 1, landscape: 4 / 3, portrait: 3 / 4 }

/** Artboard size in points for a picture of this size. */
export function getArtboard(width: number, height: number, artboard: Artboard) {
  // Illustrator cannot open artboards much larger than 16,000 points on a side.
  const own = Math.min(16, Math.max(1 / 16, width / height))
  const ratio = artboard === 'original' ? own : RATIOS[artboard]
  return {
    width: Math.round(Math.sqrt(ARTBOARD_PIXELS * ratio)),
    height: Math.round(Math.sqrt(ARTBOARD_PIXELS / ratio)),
  }
}
