// Titles and keywords for stock sites, and the CSV files they read them from.

/** In the order of their numbers, which start at 1. */
export const ADOBE_CATEGORIES = [
  ...['Animals', 'Buildings and Architecture', 'Business', 'Drinks', 'The Environment', 'States of Mind', 'Food'],
  ...['Graphic Resources', 'Hobbies and Leisure', 'Industry', 'Landscapes', 'Lifestyle', 'People'],
  ...['Plants and Flowers', 'Culture and Religion', 'Science', 'Social Issues', 'Sports', 'Technology'],
  ...['Transport', 'Travel'],
]
export const SHUTTERSTOCK_CATEGORIES = [
  ...['Animals/Wildlife', 'Arts', 'Backgrounds/Textures', 'Buildings/Landmarks', 'Business/Finance', 'Education'],
  ...['Food and drink', 'Healthcare/Medical', 'Holidays', 'Industrial', 'Nature', 'Objects', 'People', 'Religion'],
  ...['Science', 'Signs/Symbols', 'Sports/Recreation', 'Technology', 'Transportation'],
]
export const MAX_TITLE = 70
export const MAX_DESCRIPTION = 200
const MAX_ADOBE_KEYWORDS = 49
export const MAX_KEYWORDS = 50
const FEW_KEYWORDS = 7

export interface Metadata {
  title: string
  /** For Shutterstock. The title is used when it is empty. */
  description: string
  /** As typed, separated by commas or lines. */
  keywords: string
  /** Number of the Adobe Stock category, or 0. */
  adobe: number
  /** At most two of Shutterstock. */
  shutterstock: [string, string]
}

export const EMPTY: Metadata = { title: '', description: '', keywords: '', adobe: 0, shutterstock: ['', ''] }

/** Each keyword once, in the given order: the first ones matter most. */
export function readKeywords(text: string) {
  const words = new Map<string, string>()
  for (const part of text.split(/[,;\n]/)) {
    const word = part.trim().replace(/\s+/g, ' ')
    if (word && !words.has(word.toLowerCase())) words.set(word.toLowerCase(), word)
  }
  return [...words.values()]
}

export type Problem =
  | 'Write a title.'
  | 'The title is longer than 70 characters.'
  | 'The description is longer than 200 characters.'
  | 'Write at least 7 keywords.'
  | 'Only the first 50 keywords are used, and 49 on Adobe Stock.'
  | 'Choose a category for Adobe Stock.'
  | 'Choose a category for Shutterstock.'
  | 'This video is not transparent, so leave out keywords such as alpha, transparent or overlay.'

export function findProblems(metadata: Metadata, isSolidVideo: boolean): Problem[] {
  const words = readKeywords(metadata.keywords)
  const checks: [boolean, Problem][] = [
    [!metadata.title.trim(), 'Write a title.'],
    [metadata.title.trim().length > MAX_TITLE, 'The title is longer than 70 characters.'],
    [metadata.description.trim().length > MAX_DESCRIPTION, 'The description is longer than 200 characters.'],
    [words.length < FEW_KEYWORDS, 'Write at least 7 keywords.'],
    [words.length > MAX_KEYWORDS, 'Only the first 50 keywords are used, and 49 on Adobe Stock.'],
    [!metadata.adobe, 'Choose a category for Adobe Stock.'],
    [!metadata.shutterstock.some(Boolean), 'Choose a category for Shutterstock.'],
    [
      isSolidVideo && words.some((word) => /\b(alpha|transparen\w*|overlay|cut ?out)\b/i.test(word)),
      'This video is not transparent, so leave out keywords such as alpha, transparent or overlay.',
    ],
  ]
  return checks.flatMap(([isWrong, problem]) => (isWrong ? [problem] : []))
}

export interface Row {
  fileName: string
  metadata: Metadata
  isVector: boolean
}

function toCsv(rows: (string | number)[][]) {
  const write = (value: string | number) => {
    const text = String(value).replace(/\s+/g, ' ').trim()
    return /[",]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  return `\uFEFF${rows.map((row) => row.map(write).join(',')).join('\r\n')}\r\n`
}

export const toAdobeCsv = (rows: Row[]) =>
  toCsv([
    ['Filename', 'Title', 'Keywords', 'Category'],
    ...rows.map(({ fileName, metadata: { title, keywords, adobe } }) => [
      ...[fileName, title, readKeywords(keywords).slice(0, MAX_ADOBE_KEYWORDS).join(', '), adobe || ''],
    ]),
  ])

export const toShutterstockCsv = (rows: Row[]) =>
  toCsv([
    ['Filename', 'Description', 'Keywords', 'Categories', 'Editorial', 'Mature content', 'Illustration'],
    ...rows.map(({ fileName, isVector, metadata: { title, description, keywords, shutterstock } }) => [
      fileName,
      description.trim() || title,
      readKeywords(keywords).slice(0, MAX_KEYWORDS).join(', '),
      [...new Set(shutterstock.filter(Boolean))].join(','),
      ...['no', 'no', isVector ? 'yes' : 'no'],
    ]),
  ])
