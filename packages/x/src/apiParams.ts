// The parameters and names X's endpoints share (api.ts and api<Area>.ts).
import { param } from '@social-apis/core/server'
import { fetchCommunity, ID_PATTERN, USERNAME_PATTERN } from './fetch'

export const username = param.path('Nombre de usuario, sin @', 'NASA', { pattern: USERNAME_PATTERN })
export const mediaIndex = param.int(0, 3, 0, 'Qué vídeo del post (0: el primero)')
export const subtitleLanguage = param.path('Idioma, como viene en /posts/:id/subtitles (p. ej. en)', 'en', {
  pattern: /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/,
})
export const postId = (example: string, description = 'ID de /status/<id>') => param.path(description, example, { pattern: ID_PATTERN })
export const communityId = param.path('ID de /i/communities/<id>', '1493446837214187523', { pattern: ID_PATTERN })

// A community's posts only make sense if it exists (an unknown id gives an empty timeline).
export const ifCommunity = async <T>(id: string, load: () => Promise<T>) => ((await fetchCommunity({ id })) ? load() : null)

const regions = new Intl.DisplayNames('es', { type: 'region' })
const languages = new Intl.DisplayNames('es', { type: 'language' })
export const placeName = (code: string) => regions.of(code.toUpperCase()) ?? code
export const languageName = (code: string) => {
  const name = languages.of(code) ?? code
  return name[0].toUpperCase() + name.slice(1)
}
export const PERIOD_OPTIONS = [
  { value: 'day', label: 'Hoy' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
]

// Cursors of logged-in timelines, which grow with each page (Global Trending's ~300 characters a page).
export const LONG_CURSOR_PATTERN = /^[A-Za-z0-9+/=_-]{1,8000}$/
