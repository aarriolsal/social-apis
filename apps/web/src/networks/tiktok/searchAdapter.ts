import type { TikTokProfile } from '@social-apis/tiktok/api-types'
import { apiGet } from '../../lib/api'
import { tiktokApi } from './api'
import { resolveTikTokInput, resolveTikTokLink } from './links'
import type { SearchAdapter, Suggestion } from '../../lib/search'
import { t } from '../../lib/i18n'

// Without login TikTok cannot be searched: the API checks whether what was typed is an @name.
const profile = async (value: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const username = value.replace(/^@/, '')
  if (!/^[A-Za-z0-9_.]{2,40}$/.test(username)) return []
  const data = await apiGet<TikTokProfile>(tiktokApi.user(username), signal)
  return [
    {
      id: `profile:${data.username}`,
      kind: 'profile',
      label: data.username,
      sublabel: data.name || undefined,
      image: data.avatar_url,
      verified: data.is_verified,
      path: `/tiktok/@${data.username}`,
    },
  ]
}

export const tiktokSearch: SearchAdapter = {
  placeholder: t('tiktok.placeholder'),
  resolve: resolveTikTokInput,
  resolveLink: resolveTikTokLink,
  suggest: async (input, signal) => {
    const value = input.trim()
    const link = resolveTikTokLink(value)
    if (link) return [{ id: `link:${link}`, kind: 'post', label: t('net.openLink'), sublabel: value, path: link }]
    if (/^\d{15,25}$/.test(value))
      return [{ id: `video:${value}`, kind: 'post', label: t('net.openVideo'), sublabel: value, path: `/tiktok/video/${value}` }]
    if (value.replace(/^[@#]/, '').length < 2) return []
    // Searching needs a TikTok account (Accounts page); without one the page says so.
    const search: Suggestion = {
      id: `search:${value}`,
      kind: 'search',
      label: t('net.searchIn', { query: value, network: 'TikTok' }),
      sublabel: t('tiktok.withAccount'),
      path: `/tiktok/search?q=${encodeURIComponent(value)}`,
    }
    if (value.startsWith('#') || /\s/.test(value)) return [search]
    return [...(await profile(value, signal).catch(() => [])), search]
  },
}
