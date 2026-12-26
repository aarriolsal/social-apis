import { expect, test } from 'bun:test'
import { mapSearch, mapSearchSuggestions, mapSearchUsers } from '../src/mapSearch'
import type { XTweetResult } from '../src/types'

const item = (result: XTweetResult) => ({ itemContent: { tweet_results: { result } } })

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

test('mapSearchSuggestions: searches without repeats, and the profiles', () => {
  const user = { rest_id: '5', core: { screen_name: 'dani', name: 'Dani' } }
  const result = mapSearchSuggestions({
    query: 'da',
    data: {
      viewer: {
        search_search_by_raw_query: {
          global_search_typeahead: {
            items: [
              { __typename: 'TypeaheadQuerySuggestionItem', query: 'dani' },
              { __typename: 'TypeaheadQuerySuggestionItem', query: 'dani' },
              { __typename: 'TypeaheadUserItem', user_results: { result: user } },
            ],
          },
        },
      },
    },
  })
  expect(result.queries).toEqual(['dani'])
  expect(result.users.map((each) => each.username)).toEqual(['dani'])
  expect(mapSearchSuggestions({ query: 'x', data: {} })).toEqual({ query: 'x', queries: [], users: [] })
})

test('mapSearchUsers: the profiles found, as profiles', () => {
  const result = mapSearchUsers({ query: 'ana', users: [] })
  expect(result).toEqual({ query: 'ana', profiles: [] })
})
