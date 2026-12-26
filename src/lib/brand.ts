import { changeFields, type Field } from './codeFields.ts'
import { getLightness, isNeutral, withLightness } from './colors.ts'
import { FONT_NAMES, type FontName } from './fontNames.ts'
import { saveFile } from './saveFile.ts'

export interface BrandKit {
  id: string
  name: string
  /** #rrggbb */
  colors: string[]
  titleFont: FontName
  textFont: FontName
}

export const MAX_COLORS = 8

/**
 * Which brand color takes the place of which color. Dark colors stay darker than light ones, so
 * texts stay readable. Colors that are left over get the kind of color of the closest brand color,
 * with their own lightness.
 */
export function matchColors(colors: string[], palette: string[]) {
  const matches = new Map<string, string>()
  const byLightness = (a: string, b: string) => getLightness(a) - getLightness(b)
  const distance = (a: string, b: string) => Math.abs(getLightness(a) - getLightness(b))
  const from = [...new Set(colors)].filter((color) => !isNeutral(color)).sort(byLightness)
  const vivid = palette.filter((color) => !isNeutral(color))
  const to = [...new Set(vivid.length ? vivid : palette)].sort(byLightness)
  if (!to.length) return matches

  // The closest pairs that keep the order. best[i][j] uses the first i and j colors.
  const isMore = from.length > to.length
  const [few, many] = isMore ? [to, from] : [from, to]
  const best = Array.from({ length: few.length + 1 }, (_, i) =>
    new Array<number>(many.length + 1).fill(i ? Infinity : 0),
  )
  for (let i = 1; i <= few.length; i++) {
    for (let j = i; j <= many.length; j++) {
      best[i][j] = Math.min(best[i][j - 1], best[i - 1][j - 1] + distance(few[i - 1], many[j - 1]))
    }
  }
  for (let i = few.length, j = many.length; i > 0; j--) {
    if (best[i][j] === best[i][j - 1]) continue
    i--
    if (isMore) matches.set(many[j - 1], few[i])
    else matches.set(few[i], many[j - 1])
  }
  for (const color of from) {
    if (matches.has(color)) continue
    const closest = to.reduce((a, b) => (distance(color, b) < distance(color, a) ? b : a))
    matches.set(color, withLightness(closest, getLightness(color)))
  }
  return matches
}

/** The code with the colors and fonts of the kit. Black, white and grays stay. */
export function applyBrand(code: string, fields: Field[], kit: BrandKit) {
  const colors = fields.filter(({ kind }) => kind === 'color')
  const matches = matchColors(colors.map(({ value }) => value), kit.colors)
  const values = new Map<string, string>()
  for (const { id, value } of colors) values.set(id, matches.get(value) ?? value)
  fields
    .filter(({ kind }) => kind === 'font')
    .forEach(({ id, label }, i) => {
      const isTitle = i === 0 && !/kecil|small|body|isi|text|teks/i.test(label)
      values.set(id, isTitle ? kit.titleFont : kit.textFont)
    })
  return changeFields(code, fields, values).code
}

const TYPE = 'prayogi1997-brand'
export const BRAND_FILE = '.brand.json'

/** Keeps only what this app knows. Undefined when it is something else. */
export function readKit(value: unknown): BrandKit | undefined {
  const kit = value as BrandKit | null
  if (typeof kit !== 'object' || !kit) return
  if (typeof kit.name !== 'string' || !kit.name.trim() || !Array.isArray(kit.colors)) return
  const readFont = (font: unknown) => FONT_NAMES.find((name) => name === font) ?? 'Montserrat'
  return {
    id: typeof kit.id === 'string' ? kit.id : crypto.randomUUID(),
    name: kit.name.trim().slice(0, 40),
    colors: kit.colors
      .filter((color) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
      .map((color) => color.toLowerCase())
      .slice(0, MAX_COLORS),
    titleFont: readFont(kit.titleFont),
    textFont: readFont(kit.textFont),
  }
}

export function saveKitFile({ id: _, ...kit }: BrandKit) {
  const name = kit.name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'brand'
  const content = JSON.stringify({ type: TYPE, version: 1, ...kit }, null, 2)
  saveFile(content, `${name}${BRAND_FILE}`, 'application/json')
}

/** Throws when the file is something else. */
export async function readKitFile(file: File) {
  if (file.size > 100_000) throw new Error('too large')
  const content = JSON.parse(await file.text())
  const kit = content?.type === TYPE ? readKit({ ...content, id: undefined }) : undefined
  if (!kit) throw new Error('not a brand kit')
  return kit
}
