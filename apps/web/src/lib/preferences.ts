// The user's preferences: theme, language, the menu, videos. Each browser keeps them
// (localStorage), so they apply before anything loads; with a database they're also the
// user's (/api/me/settings), so they follow them to every browser: what the server has
// wins when the page loads, and every change goes to both.

import { keysOf } from '@social-apis/core'
import { useSyncExternalStore } from 'react'
import { languageChoice, setLanguage, type LanguageChoice } from './i18n'
import { loadMe } from './me'

export type Theme = 'system' | 'light' | 'dark'
export type Preferences = {
  theme: Theme
  language: LanguageChoice
  sidebar: 'expanded' | 'collapsed'
  // Videos in lists play (silent) while on screen.
  autoplay: boolean
  // Subtitles shown by themselves: 'off', or a language (the last chosen in a video).
  subtitles: string
  // Whether what's opened goes to the history.
  history: boolean
}

export const THEMES: Theme[] = ['system', 'light', 'dark']

const KEYS = {
  theme: 'social-apis:theme',
  sidebar: 'social-apis:sidebar-collapsed',
  autoplay: 'social-apis:autoplay',
  subtitles: 'social-apis:subtitles',
  history: 'social-apis:history',
}

const get = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const put = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Private mode: only for this visit.
  }
}

const read = (): Preferences => {
  const theme = get(KEYS.theme)
  return {
    theme: theme === 'light' || theme === 'dark' ? theme : 'system',
    language: languageChoice(),
    sidebar: get(KEYS.sidebar) === '1' ? 'collapsed' : 'expanded',
    autoplay: get(KEYS.autoplay) !== '0',
    subtitles: get(KEYS.subtitles) ?? 'off',
    history: get(KEYS.history) !== '0',
  }
}

// In this browser; the language reloads the page when the one shown changes.
const store = (preferences: Partial<Preferences>) => {
  if (preferences.theme) put(KEYS.theme, preferences.theme === 'system' ? null : preferences.theme)
  if (preferences.sidebar) put(KEYS.sidebar, preferences.sidebar === 'collapsed' ? '1' : '0')
  if (preferences.autoplay !== undefined) put(KEYS.autoplay, preferences.autoplay ? null : '0')
  if (preferences.subtitles) put(KEYS.subtitles, preferences.subtitles)
  if (preferences.history !== undefined) put(KEYS.history, preferences.history ? null : '0')
  if (preferences.language) setLanguage(preferences.language)
}

// ---------------------------------------------------------------- theme

const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null

// The theme drawn (index.html sets it first, before the page draws).
const applyTheme = (theme: Theme) => {
  const dark = theme === 'dark' || (theme === 'system' && Boolean(darkQuery?.matches))
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

// ---------------------------------------------------------------- store

const listeners = new Set<() => void>()
let current = read()

const changed = () => {
  current = read()
  applyTheme(current.theme)
  for (const listener of listeners) listener()
}

const save = (change: Partial<Preferences>) =>
  loadMe().then((me) =>
    me.database
      ? fetch('/api/me/settings', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) })
      : undefined,
  )

export const setPreference = <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
  if (current[key] === value) return
  store({ [key]: value })
  changed()
  void save({ [key]: value }).catch(() => undefined)
}

// The user's ones from the server: they win over this browser's. A user without any yet
// gets this browser's, so the first browser sets them.
const sync = async () => {
  const me = await loadMe()
  if (!me.user) return
  const saved = me.user.settings as Partial<Preferences>
  if (!Object.keys(saved).length) {
    await save(current).catch(() => undefined)
    return
  }
  const change = Object.fromEntries(
    keysOf(current)
      .filter((key) => saved[key] !== undefined && saved[key] !== current[key])
      .map((key) => [key, saved[key]]),
  ) as Partial<Preferences>
  if (Object.keys(change).length) {
    store(change)
    changed()
  }
}

let started = false
const start = () => {
  if (started) return
  started = true
  darkQuery?.addEventListener('change', () => applyTheme(current.theme))
  // Another tab changed them.
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith('social-apis:')) changed()
  })
  void sync()
}

export const preferences = (): Preferences => {
  start()
  return current
}

const subscribe = (listener: () => void) => {
  start()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const usePreferences = (): Preferences => useSyncExternalStore(subscribe, () => current)
