import type { XSearchSuggestions, XSearchUsers } from '@social-apis/x/api-types'
import { apiGet } from '../../lib/api'
import { xApi } from './api'
import { resolveXInput, resolveXLink } from './links'
import type { SearchAdapter, Suggestion } from '../../lib/search'

const searchFor = (query: string, sublabel: string): Suggestion => ({
  id: `search:${query}`,
  kind: 'search',
  label: `Buscar «${query}» en X`,
  sublabel,
  path: `/x/search?q=${encodeURIComponent(query)}`,
})

// With the account, what x.com's own search box suggests: searches and profiles. Null
// without one (X has no suggestions for a visitor).
const suggestions = async (query: string, signal: AbortSignal) => {
  try {
    return await apiGet<XSearchSuggestions>(xApi.searchSuggestions(query), signal)
  } catch {
    return null
  }
}

const profileOf = (profile: { username: string; name: string; avatar_url: string | null; is_verified: boolean }): Suggestion => ({
  id: `profile:${profile.username}`,
  kind: 'profile',
  label: profile.username,
  sublabel: profile.name || undefined,
  image: profile.avatar_url,
  verified: profile.is_verified,
  path: `/x/@${profile.username}`,
})

// Without the account the API only checks whether what was typed is an @name.
const profiles = async (query: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const data = await apiGet<XSearchUsers>(xApi.searchUsers(query), signal)
  return data.profiles.map(profileOf)
}

export const xSearch: SearchAdapter = {
  placeholder: '@usuario, texto para buscar o enlace de x.com…',
  resolve: resolveXInput,
  resolveLink: (input) => resolveXLink(input),
  suggest: async (input, signal) => {
    const value = input.trim()
    const link = resolveXLink(value)
    if (link) return [{ id: `link:${link}`, kind: 'post', label: 'Abrir enlace', sublabel: value, path: link }]
    if (/^\d{10,25}$/.test(value))
      return [{ id: `post:${value}`, kind: 'post', label: 'Abrir post', sublabel: value, path: `/x/status/${value}` }]
    if (value.replace(/^[@#]/, '').length < 2) return []
    // Searching needs an X account (Accounts page); without one the page says so.
    const search = searchFor(value, 'Posts y personas (con tu cuenta)')
    const suggested = await suggestions(value.replace(/^@/, ''), signal)
    if (suggested) {
      const searches = suggested.queries.filter((query) => query !== value).map((query) => searchFor(query, 'Búsqueda sugerida por X'))
      const people = suggested.users.map(profileOf)
      return value.startsWith('@') ? [...people, search, ...searches] : [search, ...searches, ...people]
    }
    if (value.startsWith('#')) return [search]
    const found = await profiles(value, signal).catch(() => [])
    // Typing an @ means a profile: those first; otherwise the search.
    return value.startsWith('@') ? [...found, search] : [search, ...found]
  },
}
