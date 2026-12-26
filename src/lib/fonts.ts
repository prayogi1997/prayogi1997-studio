// Fonts that are part of the app, so a video looks the same on every device. All of them have the
// SIL Open Font License (public/font-licenses.txt).
import archivoBlack from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2?inline'
import bebasNeue from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?inline'
import poppins400 from '@fontsource/poppins/files/poppins-latin-400-normal.woff2?inline'
import poppins600 from '@fontsource/poppins/files/poppins-latin-600-normal.woff2?inline'
import poppins700 from '@fontsource/poppins/files/poppins-latin-700-normal.woff2?inline'
import poppins900 from '@fontsource/poppins/files/poppins-latin-900-normal.woff2?inline'
import inter from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?inline'
import montserrat from '@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2?inline'
import playfair from '@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2?inline'

import type { FontName } from './fontNames'

type Face = [weight: string, file: string]

const FONTS: Record<FontName, Face[]> = {
  Montserrat: [['100 900', montserrat]],
  Inter: [['100 900', inter]],
  Poppins: [
    ['400', poppins400],
    ['600', poppins600],
    ['700', poppins700],
    ['900', poppins900],
  ],
  'Archivo Black': [['400 900', archivoBlack]],
  'Bebas Neue': [['400 900', bebasNeue]],
  'Playfair Display': [['400 900', playfair]],
}

/** What to use for fonts of Windows on a device that does not have them. */
const REPLACEMENTS: Record<string, FontName> = {
  'Segoe UI': 'Inter',
  'Segoe UI Semibold': 'Inter',
  'Segoe UI Black': 'Archivo Black',
  Arial: 'Inter',
  'Arial Black': 'Archivo Black',
  Helvetica: 'Inter',
  Verdana: 'Inter',
  Tahoma: 'Inter',
  Calibri: 'Inter',
  Impact: 'Bebas Neue',
  Georgia: 'Playfair Display',
  'Times New Roman': 'Playfair Display',
}

const installed = new Map<string, boolean>()

function isInstalled(family: string) {
  // Android uses its own font under names such as Arial, which looks different.
  if (/Android/.test(navigator.userAgent)) return false
  let known = installed.get(family)
  if (known === undefined) {
    const context = document.createElement('canvas').getContext('2d')!
    const measure = (font: string) => {
      context.font = `72px ${font}`
      return context.measureText('mmmwwwiiill10&@').width
    }
    known = ['monospace', 'serif'].some((other) => measure(`"${family}", ${other}`) !== measure(other))
    installed.set(family, known)
  }
  return known
}

/** Rules for the fonts that the code names. Others would only make the page larger. */
export function getFontStyle(code: string) {
  const isNamed = (family: string) => new RegExp(`\\b${family}\\b`, 'i').test(code)
  const used = new Map<string, Face[]>()
  for (const [family, faces] of Object.entries(FONTS)) if (isNamed(family)) used.set(family, faces)
  for (const family in REPLACEMENTS) {
    if (isNamed(family) && !isInstalled(family)) used.set(family, FONTS[REPLACEMENTS[family]])
  }
  const css = [...used]
    .flatMap(([family, faces]) =>
      faces.map(
        ([weight, file]) =>
          `@font-face{font-family:"${family}";font-weight:${weight};src:url("${file}") format("woff2")}`,
      ),
    )
    .join('')
  return { css, families: [...used.keys()] }
}
