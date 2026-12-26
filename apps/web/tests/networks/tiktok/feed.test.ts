import { describe, expect, test } from 'bun:test'
import type { TikTokVideo } from '@social-apis/tiktok/apiTypes'
import { withDom } from '../../dom'

const load = withDom(() => import('../../../src/networks/tiktok/feed'))

const video = (extra: Partial<TikTokVideo> = {}) =>
  ({
    id: '7722',
    kind: 'video',
    description: 'Hola',
    created_at: null,
    cover_url: null,
    duration: 12,
    is_pinned: false,
    stats: { plays: 1, likes: 2, comments: 3, shares: 4, saves: 5 },
    subtitles: [],
    images: [],
    ...extra,
  }) as unknown as TikTokVideo

describe('a TikTok video in a timeline', () => {
  test('who made it, or who to show when TikTok leaves the author out', () => {
    const { tiktokEntry } = load()
    const author = { name: 'NASA', username: 'nasa', avatar_url: 'https://img/a.jpg', is_verified: true }
    expect(tiktokEntry(video({ author } as Partial<TikTokVideo>)).author).toEqual({
      name: 'NASA',
      handle: 'nasa',
      avatar: 'https://img/a.jpg',
      verified: true,
    })
    expect(tiktokEntry(video(), { key: 'nasa', image: 'https://img/b.jpg' }).author).toEqual({
      name: 'nasa',
      handle: 'nasa',
      avatar: 'https://img/b.jpg',
      verified: false,
    })
    expect(tiktokEntry(video()).author.name).toBe('TikTok')
  })

  test('its counts, format and length', () => {
    const { tiktokEntry } = load()
    const entry = tiktokEntry(video())
    expect([entry.path, entry.likes, entry.replies, entry.views, entry.format, entry.duration]).toEqual([
      '/tiktok/video/7722',
      2,
      3,
      1,
      'video',
      12,
    ])
    expect(tiktokEntry(video({ kind: 'photos' })).format).toBe('photos')
  })
})
