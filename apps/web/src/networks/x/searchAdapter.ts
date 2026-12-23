import type { XSearchUsers } from '@social-apis/x/api-types'
import { apiGet } from '../../lib/api'
import { xApi } from './api'
import { resolveXInput, resolveXLink } from './links'
import type { SearchAdapter, Suggestion } from '../../lib/search'

// X has no search without login: the API checks whether what was typed is an @name.
const profiles = async (query: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const data = await apiGet<XSearchUsers>(xApi.searchUsers(query), signal)
  return data.profiles.map((profile) => ({
    id: `profile:${profile.username}`,
    kind: 'profile',
    label: profile.username,
    sublabel: profile.name || undefined,
    image: profile.avatar_url,
    verified: profile.is_verified,
    path: `/x/@${profile.username}`,
  }))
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
    const search: Suggestion = {
      id: `search:${value}`,
      kind: 'search',
      label: `Buscar «${value}» en X`,
      sublabel: 'Posts y personas (con tu cuenta)',
      path: `/x/search?q=${encodeURIComponent(value)}`,
    }
    if (value.startsWith('#')) return [search]
    const found = await profiles(value, signal).catch(() => [])
    // Typing an @ means a profile: those first; otherwise the search.
    return value.startsWith('@') ? [...found, search] : [search, ...found]
  },
}
