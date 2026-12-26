// The app's language (Spanish or English): its texts come from locales/<language>.json.
// Changing it reloads the page: many texts are made once, when their module loads (tabs,
// menus, the networks' definitions), and so they all come out in the new language.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '../locales/en.json'
import es from '../locales/es.json'

export const LANGUAGES = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'English' },
] as const
export type Language = (typeof LANGUAGES)[number]['id']
// What the user chose: one of them, or the browser's ('system').
export type LanguageChoice = Language | 'system'

const STORED = 'social-apis:language'
const isLanguage = (value: string | null | undefined): value is Language => LANGUAGES.some((item) => item.id === value)

// The one chosen in this browser; else the browser's own, when it's one of them; else Spanish.
const initial = (): Language => {
  try {
    const stored = localStorage.getItem(STORED)
    if (isLanguage(stored)) return stored
  } catch {
    // Private mode: the browser's language then.
  }
  const browser = navigator.language?.slice(0, 2)
  return isLanguage(browser) ? browser : 'es'
}

void i18n.use(initReactI18next).init({
  resources: { es: { translation: es }, en: { translation: en } },
  lng: initial(),
  fallbackLng: 'es',
  // Ready before any module that uses it runs (its texts are made on load).
  initAsync: false,
  // React already escapes what it shows.
  interpolation: { escapeValue: false },
})
document.documentElement.lang = i18n.language

export const language = (): Language => (isLanguage(i18n.language) ? i18n.language : 'es')

export const languageChoice = (): LanguageChoice => {
  try {
    const stored = localStorage.getItem(STORED)
    return isLanguage(stored) ? stored : 'system'
  } catch {
    return 'system'
  }
}

// Keeps the choice in this browser; reloads when the language shown changes.
export const setLanguage = (next: LanguageChoice) => {
  try {
    if (next === 'system') localStorage.removeItem(STORED)
    else localStorage.setItem(STORED, next)
  } catch {
    // Private mode: only for this visit.
  }
  if (initial() !== i18n.language) window.location.reload()
}

// For code outside components (definitions, formatters); components use useTranslation().
export const t = i18n.t.bind(i18n)

// A text whose key is only known at run time (a permission's, a service's, an audit action's):
// `t` only takes the catalog's keys, checked when compiling. Gives `defaultValue` (the key
// itself unless said) if neither the language shown nor Spanish has it.
export const textOf = (key: string, { defaultValue = key }: { defaultValue?: string } = {}): string => {
  const found: unknown = i18n.getResource(i18n.language, 'translation', key) ?? i18n.getResource('es', 'translation', key)
  return typeof found === 'string' ? found : defaultValue
}
