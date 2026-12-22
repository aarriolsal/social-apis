import { describe, expect, test } from 'bun:test'
import { idToShortcode, shortcodeToId } from '@social-apis/core'
import { instagramApi } from './api'
import { popularSlug, toShortcode } from './fetch'
import { mapPopular, mapPost, mapRelatedReels } from './map'
import { extractResults } from './client'

describe('instagramApi', () => {
  test('an impossible @name, code or place is not found, without asking Instagram', async () => {
    const status = async (path: string) => (await instagramApi.routes.request(path)).status
    expect(await status('/users/no%20valid')).toBe(404)
    expect(await status('/posts/ab')).toBe(404)
    expect(await status('/locations/abc')).toBe(404)
    expect(await status('/search/users')).toBe(400)
  })
})

describe('extractResults', () => {
  const block = (name: string, result: unknown) =>
    `<script>requireLazy(function(){["RelayPrefetchedStreamCache","next",[],["adp_${name}RelayPreloader_6b29abc",${JSON.stringify({ __bbox: { complete: true, result } })}]]})</script>`

  test('reads every embedded query result by name', () => {
    const html =
      '<html>' +
      block('PolarisLoggedOutPopularSearchPageQuery', { data: { a: 'text with "quotes", } and ]' } }) +
      block('OtherQuery', { data: { b: [1, { c: null }] } }) +
      '</html>'
    expect(extractResults(html)).toEqual({
      PolarisLoggedOutPopularSearchPageQuery: { data: { a: 'text with "quotes", } and ]' } },
      OtherQuery: { data: { b: [1, { c: null }] } },
    })
  })

  test('returns nothing for a page without data', () => {
    expect(extractResults('<html><body>Not found</body></html>')).toEqual({})
  })
})

describe('helpers', () => {
  test('shortcodes and ids convert both ways', () => {
    expect(shortcodeToId('DhGSoV5DadM')).toBe('4055010451615754060')
    expect(idToShortcode('4055010451615754060')).toBe('DhGSoV5DadM')
    expect(toShortcode('4055010451615754060')).toBe('DhGSoV5DadM')
    expect(toShortcode('../x')).toBeNull()
  })

  test('popular keywords become URL slugs', () => {
    expect(popularSlug(' Inteligencia Artificial ')).toBe('inteligencia-artificial')
    expect(popularSlug('#OTAN')).toBe('otan')
  })

  test('maps a popular page, merging the grid pages and the reel chain', () => {
    const reel = (code: string, extra: object) => ({
      pk: code,
      code,
      product_type: 'clips',
      media_type: 2,
      user: { username: 'someone' },
      ...extra,
    })
    const popular = mapPopular({
      keyword: 'otan',
      data: {
        page: {
          xig_logged_out_popular_search_media_info: {
            edges: [
              { node: reel('AAAAA', { play_count: 10, display_uri: 'https://cdn/a.jpg', video_versions: [{ url: 'https://cdn/a.mp4' }] }) },
            ],
          },
          popular_search_related_keywords_connection: { edges: [{ node: { query_text: 'otan 2026' } }] },
        },
        pages: [{ edges: [{ node: reel('BBBBB', { play_count: 5 }) }] }],
        chaining: [
          {
            edges: [
              { node: reel('AAAAA', { like_count: 7, taken_at: 1_800_000_000, play_count: null }) },
              { node: reel('CCCCC', { like_count: 1 }) },
            ],
          },
        ],
        errors: [],
      },
    })
    expect(popular.reels.map((item) => item.code)).toEqual(['AAAAA', 'BBBBB', 'CCCCC'])
    // Plays from the grid, likes and date from the chain.
    expect(popular.reels[0]).toMatchObject({ plays: 10, likes: 7, url: 'https://www.instagram.com/reel/AAAAA/', is_reel: true })
    expect(popular.reels[0].created_at).toBe(new Date(1_800_000_000_000).toISOString())
    expect(popular.reels[0].media[0]).toMatchObject({ type: 'video', url: 'https://cdn/a.mp4' })
    expect(popular.related).toEqual([{ keyword: 'otan 2026', label: 'otan 2026' }])
    expect(popular.incomplete).toBeNull()
  })
})

test('mapPost: tagged people once, collaborators and a linkable location', () => {
  const user = (username: string) => ({ pk: username, username })
  const post = mapPost({
    xig_polaris_media: {
      if_not_gated_logged_out: {
        pk: '1',
        code: 'abc',
        user: { ...user('author') },
        location: { pk: 212988663, name: 'Nueva York', lat: 40.7, lng: -74 },
        usertags: { in: [{ user: user('ana') }] },
        carousel_media: [{ pk: '2', code: 'x', usertags: { in: [{ user: user('ana') }, { user: user('luis') }] } }],
        coauthor_producers: [user('author'), user('marca')],
      },
      comments_connection: { edges: [] },
    },
  })
  expect(post.tagged.map((person) => person.username)).toEqual(['ana', 'luis'])
  expect(post.coauthors.map((person) => person.username)).toEqual(['marca'])
  expect(post.location).toEqual({
    id: '212988663',
    name: 'Nueva York',
    lat: 40.7,
    lng: -74,
    url: 'https://www.instagram.com/explore/locations/212988663/',
  })
})

test('mapRelatedReels: leaves out the reel itself and gives the cursor', () => {
  const related = mapRelatedReels({
    code: 'abc',
    feed: {
      edges: [{ node: { pk: '1', code: 'abc' } }, { node: { pk: '2', code: 'def' } }],
      page_info: { has_next_page: true, end_cursor: 'next' },
    },
  })
  expect(related.reels.map((reel) => reel.code)).toEqual(['def'])
  expect(related.next_cursor).toBe('next')
})
