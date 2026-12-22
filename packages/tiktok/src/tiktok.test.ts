import { describe, expect, test } from 'bun:test'
import { tiktokCatalog } from './endpoints'
import { mapComments, mapLive, mapSearch, mapUser, mapUserVideos, mapVideo } from './map'
import { tiktokRoutes } from './routes'
import type { TikTokItem } from './types'

const item = (id: string, extra: Partial<TikTokItem> = {}): TikTokItem => ({
  id,
  desc: `vídeo ${id} #gatos`,
  createTime: 1_700_000_000,
  author: { id: '9', uniqueId: 'ana', nickname: 'Ana', avatarThumb: 'https://p16/a.jpg', verified: true },
  stats: { playCount: 1000, diggCount: 50 },
  statsV2: { commentCount: '7', collectCount: '3' },
  video: { duration: 12, cover: 'https://p16/c.jpg', subtitleInfos: [{ LanguageCodeName: 'spa-ES', Url: 'https://v16/s.vtt', Format: 'webvtt' }] },
  challenges: [{ title: 'gatos' }],
  textExtra: [{ hashtagName: 'gatos' }, { hashtagName: 'humor' }],
  ...extra,
})

describe('tiktokCatalog', () => {
  test('describes every route, and only those', () => {
    const routes = tiktokRoutes.routes
      .filter((route) => route.path !== '/')
      .map((route) => `${route.method} ${route.path}`)
      .sort()
    expect(tiktokCatalog.endpoints.map((endpoint) => `${endpoint.method} ${endpoint.path}`).sort()).toEqual(routes)
  })
})

describe('mapVideo', () => {
  test('stats from stats or statsV2, unique hashtags, subtitles and links', () => {
    const video = mapVideo(item('123'))
    expect(video.url).toBe('https://www.tiktok.com/@ana/video/123')
    expect(video.stats).toEqual({ plays: 1000, likes: 50, comments: 7, shares: null, saves: 3 })
    expect(video.hashtags).toEqual(['gatos', 'humor'])
    expect(video.subtitles).toEqual([{ language: 'spa-ES', format: 'webvtt', url: 'https://v16/s.vtt' }])
    expect(video.created_at).toBe('2023-11-14T22:13:20.000Z')
    expect(video.kind).toBe('video')
  })

  test('photo posts', () => {
    const video = mapVideo(item('1', { imagePost: { images: [{ imageURL: { urlList: ['https://p16/i.jpg'] } }] }, video: {} }))
    expect(video.kind).toBe('photos')
    expect(video.cover_url).toBe('https://p16/i.jpg')
  })
})

test('mapUser: null for a missing user', () => {
  expect(mapUser({ statusCode: 0, userInfo: {} })).toBeNull()
  expect(mapUser({ userInfo: { user: { uniqueId: 'nasa', roomId: '' }, stats: { heart: 5, videoCount: 2 } } })).toMatchObject({ username: 'nasa', likes: 5, videos: 2, live_room_id: null })
})

test('pages, comments and search results', () => {
  expect(mapUserVideos({ username: 'ana', page: 2, data: { itemList: [item('2'), item('3')], hasMore: false } })).toMatchObject({ page: 2, has_more: false })
  const comments = mapComments({ id: '1', pages: [{ total: 2, comments: [{ cid: 'a', text: 'hola', user: { unique_id: 'b' } }] }, { comments: [{ cid: 'a' }, { cid: 'c', text: 'adiós' }] }] })
  expect(comments.comments.map((comment) => comment.id)).toEqual(['a', 'c'])
  expect(comments.total).toBe(2)
  const search = mapSearch({ query: 'x', type: 'top', pages: [{ data: [{ type: 1, item: item('5') }, { type: 4, user_list: [{ user_info: { unique_id: 'u', follower_count: 3 } }] }] }] })
  expect(search.videos.map((video) => video.id)).toEqual(['5'])
  expect(search.users[0]).toMatchObject({ username: 'u', followers: 3 })
})

test('mapLive skips rooms without host', () => {
  const live = mapLive({ data: [{ data: { id_str: '7', title: 't', user_count: 4, owner: { display_id: 'h', nickname: 'H' } } }, { data: { id_str: '8' } }] })
  expect(live.rooms).toHaveLength(1)
  expect(live.rooms[0].url).toBe('https://www.tiktok.com/@h/live')
})

test('bad input is 400', async () => {
  expect((await tiktokRoutes.request('/videos/abc')).status).toBe(400)
  expect((await tiktokRoutes.request('/users/a%20b')).status).toBe(400)
  expect((await tiktokRoutes.request('/search?q=x&type=bad')).status).toBe(400)
  expect((await tiktokRoutes.request('/explore?category=5')).status).toBe(400)
  expect((await tiktokRoutes.request('/users/nasa/videos?page=0')).status).toBe(400)
  expect((await tiktokRoutes.request('/users/nasa/videos?page=21')).status).toBe(400)
  expect((await tiktokRoutes.request('/videos/x1/media')).status).toBe(400)
})
