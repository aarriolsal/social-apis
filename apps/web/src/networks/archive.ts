import type { ContentSearch, StoredPost } from '@social-apis/db/apiTypes'
import { networkById } from './registry'
import { enc } from '../lib/api'
import type { FeedEntry } from '../lib/feed'
import { source } from '../lib/sources'
import { t } from '../lib/i18n'

// The archive's endpoints (search over what was kept from every network).
export const archiveApi = {
  stats: () => '/api/content/stats',
  // What a search's posts add up to: total, per day, by network, top authors.
  searchStats: (params: URLSearchParams) => `/api/content/search/stats?${params}`,
  search: (params: URLSearchParams, offset = 0) => {
    const query = new URLSearchParams(params)
    query.delete('offset')
    if (offset) query.set('offset', String(offset))
    return `/api/content/search?${query}`
  },
  profiles: (q: string, network?: string | null) => `/api/content/profiles?q=${enc(q)}${network ? `&network=${enc(network)}` : ''}`,
  profile: (network: string, username: string) => `/api/content/profiles/${enc(network)}/${enc(username)}`,
  hashtags: () => '/api/content/hashtags?limit=40',
  // A profile's kept stories (origin «story»), newest first.
  stories: (network: string, username: string) =>
    `/api/content/search?network=${enc(network)}&author=${enc(username)}&origin=story&limit=100`,
}

// A kept post in the timeline (the same look as «Siguiendo»).
export const storedEntry = (post: StoredPost): FeedEntry => ({
  id: post.id,
  network: post.network,
  path: post.path,
  author: {
    name: post.author?.name || post.author?.username || networkById(post.network)?.name || post.network,
    handle: post.author?.username ?? null,
    avatar: post.author?.avatar_url ?? null,
    verified: post.author?.verified ?? false,
  },
  text: post.text,
  created_at: post.created_at,
  deletedAt: post.deleted_at,
  media: post.media
    .filter((item) => item.url || item.thumbnail_url)
    .map((item) => ({
      type: item.type === 'video' && item.url ? 'video' : 'image',
      url: item.type === 'video' && item.url ? item.url : (item.url ?? item.thumbnail_url),
      thumbnail_url: item.thumbnail_url,
      width: item.width ?? null,
      height: item.height ?? null,
    })),
  cover: null,
  likes: post.likes,
  replies: post.replies,
  views: post.views,
  extra: [{ icon: 'repost', label: t('counts.reposts'), value: post.reposts }],
  loadComments: networkById(post.network)?.comments?.(post.id),
})

// A search of the archive as a source that pages (usePagedSources, PagedFeed): 20 at a time.
export const archiveSource = (params: URLSearchParams) =>
  source(archiveApi.search(params), (data: ContentSearch) => data.posts.map(storedEntry), {
    next: (data) => (data.offset + data.posts.length < data.total ? archiveApi.search(params, data.offset + data.posts.length) : null),
  })
