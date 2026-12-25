import type { XSearchSuggestions, XSearchUsers } from '@social-apis/x/api-types'
import { apiGet } from '../../lib/api'
import { xApi } from './api'
import { resolveXInput, resolveXLink } from './links'
import type { SearchAdapter, Suggestion } from '../../lib/search'
import { t } from '../../lib/i18n'

const searchFor = (query: string, sublabel: string): Suggestion => ({
  id: `search:${query}`,
  kind: 'search',
  label: t('net.searchIn', { query, network: 'X' }),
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
  placeholder: t('x.placeholder'),
  resolve: resolveXInput,
  resolveLink: (input) => resolveXLink(input),
  suggest: async (input, signal) => {
    const value = input.trim()
    const link = resolveXLink(value)
    if (link) return [{ id: `link:${link}`, kind: 'post', label: t('net.openLink'), sublabel: value, path: link }]
    if (/^\d{10,25}$/.test(value))
      return [{ id: `post:${value}`, kind: 'post', label: t('x.openPost'), sublabel: value, path: `/x/status/${value}` }]
    if (value.replace(/^[@#]/, '').length < 2) return []
    // Searching needs an X account (Accounts page); without one the page says so.
    const search = searchFor(value, t('x.withAccount'))
    const suggested = await suggestions(value.replace(/^@/, ''), signal)
    if (suggested) {
      const searches = suggested.queries.filter((query) => query !== value).map((query) => searchFor(query, t('x.suggested')))
      const people = suggested.users.map(profileOf)
      return value.startsWith('@') ? [...people, search, ...searches] : [search, ...searches, ...people]
    }
    if (value.startsWith('#')) return [search]
    const found = await profiles(value, signal).catch(() => [])
    // Typing an @ means a profile: those first; otherwise the search.
    return value.startsWith('@') ? [...found, search] : [search, ...found]
  },
}
