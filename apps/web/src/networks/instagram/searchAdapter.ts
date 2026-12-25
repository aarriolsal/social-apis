import type { InstagramSearchUsers } from '@social-apis/instagram/api-types'
import { apiGet } from '../../lib/api'
import { instagramApi } from './api'
import { popularSlug, resolveInstagramInput, resolveInstagramLink } from './links'
import { progressive, type SearchAdapter, type Suggestion } from '../../lib/search'
import { t } from '../../lib/i18n'

const MAX_PROFILES = 5

// Profiles come from Threads (same accounts as Instagram); see packages/instagram/src/search.ts.
const profiles = async (query: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const data = await apiGet<InstagramSearchUsers>(instagramApi.searchUsers(query), signal)
  return data.profiles.slice(0, MAX_PROFILES).map((profile) => ({
    id: `profile:${profile.username}`,
    kind: 'profile',
    label: profile.username,
    sublabel: profile.full_name || undefined,
    image: profile.profile_pic_url,
    verified: profile.is_verified,
    path: `/instagram/@${profile.username}`,
  }))
}

const popular = (value: string): Suggestion => {
  const slug = popularSlug(value)
  return {
    id: `popular:${slug}`,
    kind: 'tag',
    label: t('instagram.popularAbout', { topic: value.replace(/^#/, '') }),
    sublabel: t('instagram.topReelsOfTopic'),
    path: `/instagram/popular/${encodeURIComponent(slug)}`,
  }
}

export const instagramSearch: SearchAdapter = {
  placeholder: t('instagram.placeholder'),
  resolve: resolveInstagramInput,
  resolveLink: (input) => resolveInstagramLink(input),
  suggest: async (input, signal, update) => {
    const value = input.trim()
    const link = resolveInstagramLink(value)
    if (link) return [{ id: `link:${link}`, kind: 'post', label: t('net.openLink'), sublabel: value, path: link }]

    // @name: only profiles; #topic: only its popular page; text: both.
    if (value.startsWith('#')) return value.length > 1 ? [popular(value)] : []
    const name = value.replace(/^@/, '')
    if (!name) return []

    const extra = value.startsWith('@') || value.length < 2 ? [] : [popular(value)]
    const found = await progressive([profiles(name, signal)], (partial) => update([...partial, ...extra]))
    return [...found, ...extra]
  },
}
