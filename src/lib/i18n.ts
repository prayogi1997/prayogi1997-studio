import { create } from 'zustand'
import { INDONESIAN } from './indonesian'

export type Language = 'id' | 'en'
/** The English texts are the names of the translations. */
export type Text = keyof typeof INDONESIAN

const KEY = 'language'

function readLanguage(): Language {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'id'
  } catch {
    return 'id'
  }
}

export const useLanguage = create<Language>()(readLanguage)

const applyToPage = (language: Language) => (document.documentElement.lang = language)
applyToPage(useLanguage.getState())
useLanguage.subscribe(applyToPage)

/** App.tsx draws everything again when this changes. */
export function setLanguage(language: Language) {
  useLanguage.setState(language, true)
  try {
    localStorage.setItem(KEY, language)
  } catch {
    // Only lasts until the page is closed.
  }
}

const translate = (text: string) =>
  useLanguage.getState() === 'id' ? ((INDONESIAN as Record<string, string>)[text] ?? text) : text

/** The text in the chosen language, with {names} replaced by values. */
export const t = (text: Text, values: Record<string, string | number> = {}) =>
  translate(text).replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match))

/** For labels that may also be names, such as "MP4". Those stay as they are. */
export const tr = translate

/** Messages of the renderer are English. Some end with a detail, such as an address. */
export function trError(message: string) {
  const whole = translate(message)
  if (whole !== message) return whole
  const start = Object.keys(INDONESIAN).find((text) => /[.:]$/.test(text) && message.startsWith(`${text} `))
  return start ? translate(start) + message.slice(start.length) : message
}
