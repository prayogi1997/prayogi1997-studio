/** Fonts that are part of the app. See fonts.ts. */
export const FONT_NAMES = [
  'Montserrat',
  'Inter',
  'Poppins',
  'Archivo Black',
  'Bebas Neue',
  'Playfair Display',
] as const

export type FontName = (typeof FONT_NAMES)[number]
