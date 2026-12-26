import { expect, test } from 'bun:test'
import { mapCommunity, mapCommunityMedia, mapCommunityPosts } from '../src/mapCommunity'

test('mapCommunity: its details, banner and creator', () => {
  const community = mapCommunity({
    community_results_by_rest_id: {
      result: {
        rest_id: '77',
        name: 'Gatos',
        description: 'De gatos',
        member_count: 12,
        created_at: 1_700_000_000_000,
        join_policy: 'Open',
        default_banner_media_results: { result: { media_info: { original_img_url: 'https://pbs.twimg.com/default.jpg' } } },
        creator_results: { result: { rest_id: '1', core: { screen_name: 'ana', name: 'Ana' } } },
        rules: [{ name: 'Solo gatos' }],
      },
    },
  })
  expect(community).toMatchObject({
    id: '77',
    name: 'Gatos',
    url: 'https://x.com/i/communities/77',
    members: 12,
    created_at: '2023-11-14T22:13:20.000Z',
    is_open: true,
    is_nsfw: false,
    banner_url: 'https://pbs.twimg.com/default.jpg',
    rules: [{ name: 'Solo gatos', description: null }],
  })
  expect(community.creator?.username).toBe('ana')
})

test('mapCommunity: fails when X answers no community', () => {
  expect(() => mapCommunity({})).toThrow('community_results_by_rest_id.result')
})

test('its posts and its media: an empty timeline is no posts', () => {
  expect(mapCommunityPosts({ id: '77', data: {} })).toEqual({ id: '77', posts: [] })
  expect(mapCommunityMedia({ id: '77', data: {} })).toEqual({ id: '77', posts: [] })
})
