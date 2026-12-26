// The archive's filters as they travel in the URL (/archivo?network=…&hashtag=a,b…), and
// what each one may be.
import { t } from '../lib/i18n'

export type Update = (changes: Record<string, string | null>) => void

// Enough for a glance; the rest come up by searching.
export const CLOUD_SIZE = 28

export const SORTS = [
  ['date', t('archive.recent')],
  ['relevance', t('archive.relevant')],
] as const

export const FILTER_KEYS = ['network', 'origin', 'hashtag', 'hashtag_mode', 'media', 'deleted', 'from', 'to', 'sort', 'author'] as const

// Where posts were kept from besides their author (as /api/content/search's origin=).
export const ORIGINS = [
  ['trend', t('stats.origin.trend')],
  ['search', t('stats.origin.search')],
  ['tag', t('stats.origin.tag')],
  ['place', t('stats.origin.place')],
  ['community', t('stats.origin.community')],
  ['story', t('stats.origin.story')],
] as const

// The chosen hashtags travel as ?hashtag=a,b (&hashtag_mode=all to need every one).
export const tagsOf = (params: URLSearchParams) => (params.get('hashtag') ?? '').split(',').filter(Boolean)
export const MATCHES = [
  ['any', t('archive.any')],
  ['all', t('archive.every')],
] as const

// How many filters are in use (each chosen hashtag counts), for the badge on the button.
export const filterCount = (params: URLSearchParams) =>
  FILTER_KEYS.filter((key) => key !== 'hashtag' && key !== 'hashtag_mode' && params.get(key)).length + tagsOf(params).length

// The hashtags left once one is added or removed: the match mode only means something with two.
export const withTags = (tags: string[]) => ({ hashtag: tags.join(',') || null, ...(tags.length < 2 ? { hashtag_mode: null } : {}) })
