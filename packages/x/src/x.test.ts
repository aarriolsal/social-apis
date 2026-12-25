import { describe, expect, test } from 'bun:test'
import { xApi } from './api'
import { mapHome, mapSearch, mapTweet, mapTweetPage, mapUserHighlights, mapUserPosts, timelineTweets } from './map'
import { usernameCandidates } from './search'
import type { XTweetResult } from './types'

const author = { rest_id: '1', core: { screen_name: 'ana', name: 'Ana' }, avatar: { image_url: 'https://pbs.twimg.com/a_normal.jpg' } }

const tweet = (id: string, extra: Partial<XTweetResult> = {}): XTweetResult => ({
  __typename: 'Tweet',
  rest_id: id,
  core: { user_results: { result: author } },
  details: { full_text: `post ${id}`, created_at_ms: 1_700_000_000_000 },
  counts: { favorite_count: 3 },
  ...extra,
})

const item = (result: XTweetResult) => ({ itemContent: { tweet_results: { result } } })

describe('xApi', () => {
  // Answered before asking X: no network needed.
  const status = async (path: string) => (await xApi.routes.request(path)).status

  test('checks its parameters', async () => {
    expect(await status('/trending?period=hour')).toBe(400)
    expect(await status('/trending?place=ZZ')).toBe(400)
    expect(await status('/trending?category=g1925949452197478400&topic=futbol')).toBe(400)
    expect(await status('/trending?cursor=abc')).toBe(400)
    expect(await status('/search')).toBe(400)
  })

  test('an impossible id or @name is not found', async () => {
    expect(await status('/users/no-valid-name')).toBe(404)
    expect(await status('/posts/abc')).toBe(404)
  })

  test('lists the places without asking X', async () => {
    const places = (await (await xApi.routes.request('/trending/places')).json()) as { places: unknown[] }
    expect(places.places.length).toBe(68)
  })
})

describe('mapTweet', () => {
  test('visible text: without the leading @replies, with real links and decoded entities', () => {
    const post = mapTweet(
      tweet('5', {
        details: { full_text: '@bob mira 🚀 https://t.co/abc &amp; más https://t.co/media', display_text_range: [5, 38] },
        url_entities: [{ url: 'https://t.co/abc', expanded_url: 'https://midu.dev' }],
      }),
    )
    expect(post.text).toBe('mira 🚀 https://midu.dev & más')
    expect(post.author?.avatar_url).toBe('https://pbs.twimg.com/a_400x400.jpg')
    expect(post.url).toBe('https://x.com/ana/status/5')
  })

  test('long posts use the note text; videos their best mp4; cards become a link', () => {
    const post = mapTweet(
      tweet('6', {
        note_tweet: { note_tweet_results: { result: { text: 'texto largo' } } },
        media_entities2: [
          {
            type: 'video',
            media_url_https: 'https://pbs.twimg.com/thumb.jpg',
            video_info: {
              variants: [
                { content_type: 'application/x-mpegURL', url: 'https://video/pl.m3u8' },
                { content_type: 'video/mp4', bitrate: 832000, url: 'https://video/mid.mp4' },
                { content_type: 'video/mp4', bitrate: 2176000, url: 'https://video/high.mp4' },
              ],
            },
          },
        ],
        card: {
          legacy: {
            binding_values: [
              { key: 'card_url', value: { string_value: 'https://t.co/card' } },
              { key: 'title', value: { string_value: 'Título' } },
            ],
          },
        },
        url_entities: [{ url: 'https://t.co/card', expanded_url: 'https://example.com' }],
        quoted_tweet_results: { result: { __typename: 'TweetWithVisibilityResults', rest_id: '7', tweet: tweet('7') } },
      }),
    )
    expect(post.text).toBe('texto largo')
    expect(post.media[0]).toMatchObject({
      type: 'video',
      url: 'https://video/high.mp4',
      thumbnail_url: 'https://pbs.twimg.com/thumb.jpg?name=large',
    })
    expect(post.link).toMatchObject({ url: 'https://example.com', title: 'Título' })
    expect(post.quoted?.id).toBe('7')
  })
})

describe('timelines', () => {
  test('pinned apart, conversation modules flattened, tombstones skipped', () => {
    const { pinned, posts } = timelineTweets({
      instructions: [
        { __typename: 'TimelinePinEntry', entry: { entry_id: 'tweet-1', content: item(tweet('1')) } },
        {
          __typename: 'TimelineAddEntries',
          entries: [
            { entry_id: 'tweet-2', content: item(tweet('2')) },
            { entry_id: 'conversationthread-3', content: { items: [{ item: item(tweet('3')) }, { item: item(tweet('4')) }] } },
            { entry_id: 'tweet-9', content: item({ __typename: 'TweetTombstone', rest_id: '9' }) },
            { entry_id: 'cursor-bottom', content: { value: 'x' } },
          ],
        },
      ],
    })
    expect(pinned?.id).toBe('1')
    expect(posts.map((post) => post.id)).toEqual(['2', '3', '4'])
  })

  test('profile posts do not repeat the pinned one', () => {
    const timeline = {
      instructions: [
        { __typename: 'TimelinePinEntry', entry: { entry_id: 'tweet-1', content: item(tweet('1')) } },
        {
          __typename: 'TimelineAddEntries',
          entries: [
            { entry_id: 'tweet-1', content: item(tweet('1')) },
            { entry_id: 'tweet-2', content: item(tweet('2')) },
          ],
        },
      ],
    }
    const result = mapUserPosts({
      username: 'ana',
      sort: 'recent',
      data: { user_result_by_screen_name: { result: { profile_user_originals_timeline: { timeline } } } },
    })
    expect(result.posts.map((post) => post.id)).toEqual(['2'])
  })

  test('a post page splits parents and replies around the post', () => {
    const page = mapTweetPage({
      tweet: { tweet_result_by_rest_id: { result: tweet('2') } },
      detail: {
        threaded_conversation_with_injections_v2: {
          instructions: [
            {
              __typename: 'TimelineAddEntries',
              entries: ['1', '2', '3'].map((id) => ({ entry_id: `tweet-${id}`, content: item(tweet(id)) })),
            },
          ],
        },
      },
    })
    expect(page.parents.map((post) => post.id)).toEqual(['1'])
    expect(page.reply_list.map((post) => post.id)).toEqual(['3'])
  })
})

test('usernameCandidates: as typed, joined and with underscores, only valid @names', () => {
  expect(usernameCandidates('@MiduDev')).toEqual(['midudev'])
  expect(usernameCandidates('elon musk')).toEqual(['elonmusk', 'elon_musk'])
  expect(usernameCandidates('inteligencia artificial generativa')).toEqual([])
})

test('mapSearch: posts in the older "legacy" shape and people results', () => {
  const legacyTweet = {
    __typename: 'Tweet',
    rest_id: '8',
    core: {
      user_results: {
        result: {
          rest_id: '2',
          legacy: { screen_name: 'bob', name: 'Bob', profile_image_url_https: 'https://pbs.twimg.com/b_normal.png' },
        },
      },
    },
    legacy: {
      full_text: 'hola &lt;3',
      created_at: 'Wed Oct 10 20:19:24 +0000 2018',
      favorite_count: 7,
      display_text_range: [0, 10] as [number, number],
    },
  }
  const person = { rest_id: '3', legacy: { screen_name: 'carla', name: 'Carla', description: 'bio', followers_count: 10 } }
  const result = mapSearch({
    query: 'hola',
    type: 'top',
    data: {
      data: {
        search: {
          timeline: {
            instructions: [
              {
                __typename: 'TimelineAddEntries',
                entries: [
                  { entry_id: 'tweet-8', content: item(legacyTweet) },
                  { entry_id: 'user-3', content: { itemContent: { __typename: 'TimelineUser', user_results: { result: person } } } },
                ],
              },
            ],
          },
        },
      },
    },
  })
  expect(result.posts[0]).toMatchObject({ id: '8', text: 'hola <3', likes: 7, created_at: '2018-10-10T20:19:24.000Z' })
  expect(result.posts[0].author).toMatchObject({ username: 'bob', avatar_url: 'https://pbs.twimg.com/b_400x400.png' })
  expect(result.users).toEqual([
    { id: '3', username: 'carla', name: 'Carla', avatar_url: null, is_verified: false, bio: 'bio', followers: 10 },
  ])
})

test('mapUserHighlights: posts and the next page cursor, none when a page is empty', () => {
  const page = (entries: unknown[]) => ({
    user_result_by_screen_name: { result: { highlights: { timeline: { instructions: [{ __typename: 'TimelineAddEntries', entries }] } } } },
  })
  const cursor = {
    entry_id: 'cursor-bottom-1',
    content: { __typename: 'TimelineTimelineCursor', cursor_type: 'Bottom', value: 'DAABCgAB' },
  }
  const top = { entry_id: 'cursor-top-1', content: { __typename: 'TimelineTimelineCursor', cursor_type: 'Top', value: 'TOP' } }
  const full = mapUserHighlights({ username: 'nasa', data: page([{ entry_id: 'tweet-1', content: item(tweet('1')) }, top, cursor]) })
  expect(full.posts.map((post) => post.id)).toEqual(['1'])
  expect(full.next_cursor).toBe('DAABCgAB')
  expect(mapUserHighlights({ username: 'nasa', data: page([top, cursor]) }).next_cursor).toBeNull()
})

describe('logged-in timelines', () => {
  test('a repost is the post it shares, saying who reposted it', () => {
    const original = tweet('9', {
      core: { user_results: { result: { ...author, rest_id: '2', core: { screen_name: 'nasa', name: 'NASA' } } } },
    })
    const post = mapTweet(tweet('8', { legacy: { retweeted_status_results: { result: original } } }))
    expect(post.id).toBe('9')
    expect(post.author?.username).toBe('nasa')
    expect(post.reposted_by).toBe('ana')
    expect(mapTweet(tweet('7')).reposted_by).toBeNull()
  })

  test('the later pages of a media grid come as items added to its module', () => {
    const { posts } = timelineTweets({
      instructions: [{ __typename: 'TimelineAddToModule', module_items: [{ item: item(tweet('5')) }, { item: item(tweet('6')) }] }],
    })
    expect(posts.map((post) => post.id)).toEqual(['5', '6'])
  })

  test('replies are kept with what they answer', () => {
    const post = mapTweet(
      tweet('4', { reply_to_results: { rest_id: '3' }, reply_to_user_results: { result: { core: { screen_name: 'bob' } } } }),
    )
    expect(post.reply_to).toEqual({ id: '3', username: 'bob' })
  })
})

describe('mapHome', () => {
  test('keeps the posts of the home without its ads, with the next cursor', () => {
    const data = {
      home: {
        home_timeline_urt: {
          instructions: [
            {
              __typename: 'TimelineAddEntries',
              entries: [
                { entry_id: 'tweet-1', content: item(tweet('1')) },
                { entry_id: 'promoted-tweet-2-abc', content: item(tweet('2')) },
                { entry_id: 'tweet-3', content: item(tweet('3')) },
                { entry_id: 'cursor-bottom-4', content: { cursor_type: 'Bottom', value: 'next' } },
              ],
            },
          ],
        },
      },
    }
    const page = mapHome({ feed: 'for-you', data })
    expect(page.posts.map((post) => post.id)).toEqual(['1', '3'])
    expect(page.next_cursor).toBe('next')
  })
})

test('timelineTweets: leaves out «Discover more» under the replies', () => {
  const tweet = (id: string) => ({
    __typename: 'TimelineTweet',
    tweet_results: {
      result: { __typename: 'Tweet', rest_id: id, legacy: { full_text: id, created_at: 'Wed Oct 10 20:19:24 +0000 2018' }, core: {} },
    },
  })
  const { posts } = timelineTweets({
    instructions: [
      {
        __typename: 'TimelineAddEntries',
        entries: [
          { entry_id: 'conversationthread-1', content: { items: [{ item: { itemContent: tweet('1') } }] } },
          { entry_id: 'tweetdetailrelatedtweets-2', content: { items: [{ item: { itemContent: tweet('2') } }] } },
        ],
      },
    ],
  } as never)
  expect(posts.map((post) => post.id)).toEqual(['1'])
})
