// Searching X needs a logged-in account (see @social-apis/accounts): its SearchByRawQuery,
// as x.com/search asks it, one page per call with a cursor for the next, and the
// suggestions of its search box (globalSearchTypeaheadQuery, 404 without a session).

import { graphqlWithAccount } from './account-graphql'
import { LOGGED_IN_TWEET_FLAGS, QUERIES } from './queries'

export const SEARCH_TYPES = ['top', 'latest', 'people', 'media'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

const PRODUCT: Record<SearchType, string> = { top: 'Top', latest: 'Latest', people: 'People', media: 'Media' }

export const searchWithAccount = ({ query, type, cursor }: { query: string; type: SearchType; cursor?: string }) =>
  graphqlWithAccount(QUERIES.SEARCH, {
    rawQuery: query,
    count: 20,
    querySource: 'typed_query',
    product: PRODUCT[type],
    withMediaGridTweet: type === 'media',
    ...(cursor ? { cursor } : {}),
    ...LOGGED_IN_TWEET_FLAGS,
  })

// What x.com suggests while typing in its search box: searches and profiles.
export const searchSuggestionsWithAccount = ({ query }: { query: string }) =>
  graphqlWithAccount(QUERIES.SEARCH_TYPEAHEAD, {
    query,
    cashtagQuery: query,
    withCashtag: false,
    __relay_internal__pv__typeaheadsportsenabledrelayprovider: true,
    __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
  })
