import { describe, expect, test } from 'bun:test'
import { tiktokApi } from './api'
import {
  mapCommentReplies,
  mapComments,
  mapLive,
  mapPlaylistPage,
  mapSearch,
  mapUser,
  mapUserPlaylists,
  mapUserReposts,
  mapUserStories,
  mapUserVideos,
  mapVideo,
} from './map'
import type { TikTokItem } from './types'

const item = (id: string, extra: Partial<TikTokItem> = {}): TikTokItem => ({
  id,
  desc: `vídeo ${id} #gatos`,
  createTime: 1_700_000_000,
  author: { id: '9', uniqueId: 'ana', nickname: 'Ana', avatarThumb: 'https://p16/a.jpg', verified: true },
  stats: { playCount: 1000, diggCount: 50 },
  statsV2: { commentCount: '7', collectCount: '3' },
  video: {
    duration: 12,
    cover: 'https://p16/c.jpg',
    subtitleInfos: [{ LanguageCodeName: 'spa-ES', Url: 'https://v16/s.vtt', Format: 'webvtt' }],
  },
  challenges: [{ title: 'gatos' }],
  textExtra: [{ hashtagName: 'gatos' }, { hashtagName: 'humor' }],
  ...extra,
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
  expect(mapUser({ userInfo: { user: { uniqueId: 'nasa', roomId: '' }, stats: { heart: 5, videoCount: 2 } } })).toMatchObject({
    username: 'nasa',
    likes: 5,
    videos: 2,
    live_room_id: null,
  })
})

test('pages, comments and search results, with the cursor of the next page', () => {
  const videos = mapUserVideos({
    username: 'ana',
    data: {
      itemList: [
        { ...item('2'), createTime: 200 },
        { ...item('3'), createTime: 100 },
      ],
      hasMorePrevious: true,
    },
  })
  expect(videos.videos.map((video) => video.id)).toEqual(['2', '3'])
  // Older than its last video, in milliseconds.
  expect(videos.next_cursor).toBe('100000')
  expect(mapUserVideos({ username: 'ana', data: { itemList: [item('2')], hasMorePrevious: false } }).next_cursor).toBeNull()

  const comments = mapComments({
    id: '1',
    data: { total: 2, comments: [{ cid: 'a', text: 'hola', user: { unique_id: 'b' } }, { text: 'sin id' }], has_more: 1, cursor: 20 },
  })
  expect(comments.comments.map((comment) => comment.id)).toEqual(['a'])
  expect(comments.total).toBe(2)
  expect(comments.next_cursor).toBe('20')
  expect(mapComments({ id: '1', data: { comments: [], has_more: 0, cursor: 40 } }).next_cursor).toBeNull()

  // A reply to another reply says which one, and its author when it's in the page.
  const replies = mapCommentReplies({
    id: '1',
    comment: 'a',
    data: {
      comments: [
        { cid: 'r1', text: 'primera', reply_to_reply_id: '0', user: { unique_id: 'ana' } },
        { cid: 'r2', text: 'a ana', reply_to_reply_id: 'r1', user: { unique_id: 'luis' } },
        { cid: 'r3', text: 'a otra', reply_to_reply_id: 'r9', user: { unique_id: 'eva' } },
      ],
      has_more: 0,
    },
  })
  expect(replies.comments.map((reply) => reply.reply_to)).toEqual([null, { id: 'r1', username: 'ana' }, { id: 'r9', username: null }])

  const search = mapSearch({
    query: 'x',
    type: 'top',
    data: {
      data: [
        { type: 1, item: item('5') },
        { type: 4, user_list: [{ user_info: { unique_id: 'u', follower_count: 3 } }] },
      ],
    },
  })
  expect(search.videos.map((video) => video.id)).toEqual(['5'])
  expect(search.users[0]).toMatchObject({ username: 'u', followers: 3 })
  expect(search.next_cursor).toBeNull()
})

test("reposts and playlists, with TikTok's own cursor", () => {
  const reposts = mapUserReposts({ username: 'ana', data: { itemList: [item('5'), { desc: 'sin id' }], hasMore: true, cursor: '30' } })
  expect(reposts.videos.map((video) => video.id)).toEqual(['5'])
  expect(reposts.next_cursor).toBe('30')

  const playlists = mapUserPlaylists({
    username: 'ana',
    data: {
      playList: [{ mixId: '77', mixName: 'Luna', cover: 'https://p16/l.jpg', videoCount: 6 }, { name: 'sin id' }],
      hasMore: false,
      cursor: '2',
    },
  })
  const stories = mapUserStories({ username: 'ana', data: { itemList: [item('9')], HasMoreAfter: true, MaxCursor: '123' } })
  expect(stories.stories.map((story) => story.id)).toEqual(['9'])
  expect(stories.next_cursor).toBe('123')

  expect(playlists.playlists).toEqual([{ id: '77', name: 'Luna', cover_url: 'https://p16/l.jpg', video_count: 6 }])
  expect(playlists.next_cursor).toBeNull()

  const page = mapPlaylistPage({
    id: '77',
    data: { detail: { mixInfo: { id: '77', name: 'Luna', videoCount: 1 } }, items: { itemList: [item('8')], hasMore: false } },
  })
  expect(page).toMatchObject({ id: '77', name: 'Luna', video_count: 1, author: { username: 'ana' }, next_cursor: null })
  expect(page.videos).toHaveLength(1)
})

test('mapLive skips rooms without host', () => {
  const live = mapLive({
    data: [{ data: { id_str: '7', title: 't', user_count: 4, owner: { display_id: 'h', nickname: 'H' } } }, { data: { id_str: '8' } }],
  })
  expect(live.rooms).toHaveLength(1)
  expect(live.rooms[0].url).toBe('https://www.tiktok.com/@h/live')
})

test('bad options are 400, impossible ids 404 (answered without asking TikTok)', async () => {
  const status = async (path: string) => (await tiktokApi.routes.request(path)).status
  expect(await status('/search?q=x&type=bad')).toBe(400)
  expect(await status('/explore?category=5')).toBe(400)
  expect(await status('/users/nasa/videos?cursor=abc')).toBe(400)
  expect(await status('/videos/7716174815970856210/comments?cursor=-1')).toBe(400)
  expect(await status('/users/nasa/reposts?cursor=abc')).toBe(400)
  expect(await status('/playlists/abc')).toBe(404)
  expect(await status('/videos/abc')).toBe(404)
  expect(await status('/users/a%20b')).toBe(404)
  expect(await status('/videos/x1/media')).toBe(404)
})
