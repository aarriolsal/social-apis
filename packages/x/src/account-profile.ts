// A profile's tabs with the connected account: its posts, replies, reposts and media, page
// after page (a cursor), as x.com's profile asks them logged in (account-graphql.ts). Logged
// out, X gives only the last 5 posts and none of the other tabs.

import { graphqlWithAccount } from './account-graphql'
import { QUERIES, LOGGED_IN_TWEET_FLAGS } from './queries'
import type { XUserPostsData } from './types'

export const PROFILE_TABS = ['posts', 'replies', 'reposts', 'media'] as const
export type ProfileTab = (typeof PROFILE_TABS)[number]

const QUERY: Record<ProfileTab, { name: string; id: string }> = {
  posts: QUERIES.ACCOUNT_USER_POSTS,
  replies: QUERIES.ACCOUNT_USER_REPLIES,
  reposts: QUERIES.ACCOUNT_USER_REPOSTS,
  media: QUERIES.ACCOUNT_USER_MEDIA,
}

export const fetchProfileTabWithAccount = async ({ username, tab, cursor }: { username: string; tab: ProfileTab; cursor?: string }) => {
  const data = await graphqlWithAccount<XUserPostsData>(QUERY[tab], {
    screenName: username,
    count: 20,
    ...(tab === 'posts' ? { sortByMostLiked: null } : {}),
    ...(cursor ? { cursor } : {}),
    ...LOGGED_IN_TWEET_FLAGS,
  })
  // An unknown (or suspended) user has no result.
  return data.user_result_by_screen_name?.result ? data : null
}
