import { shortcodeToId } from '@social-apis/core'
import { graphql, ThreadsApiError } from './client'
import { QUERIES, REQUEST_TIMEOUT_MS, TAG_PAGE_URL, USER_AGENT } from './consts'
import type { ThreadsQuery } from './queries'
import type {
  ThreadsMediaDataResponse,
  ThreadsPostParentsResponse,
  ThreadsPostRelatedResponse,
  ThreadsPostRepliesResponse,
  ThreadsPostResponse,
  ThreadsSearchProfilesResponse,
  ThreadsSearchTagsResponse,
  ThreadsSearchPostsResponse,
  ThreadsTagValidationResponse,
  ThreadsUserByUsernameResponse,
  ThreadsUserInterestsResponse,
  ThreadsUserLinksResponse,
  ThreadsUserProfileResponse,
} from './types'
import { SEARCH_SOURCES, type SearchResponses, type SearchSort, type SearchSource } from './search'

// A user's id from their @name (the other user queries need it), or null when unknown.
export const fetchUserId = async (username: string) => {
  const data = await graphql<ThreadsUserByUsernameResponse>(QUERIES.USER_BY_USERNAME, { username })
  return data.data?.user?.pk ?? null
}

// The user's data, by @name (null when unknown), loaded with their id.
const byUsername = async <T>(username: string, load: (userId: string) => Promise<T | null>) => {
  const userId = await fetchUserId(username)
  return userId ? load(userId) : null
}

// For unknown users the feed queries fail with a generic error: only then check whether the
// user exists, to answer 404 instead of an upstream failure.
const userFeed = (username: string, query: ThreadsQuery) =>
  byUsername(username, async (userId) => {
    try {
      const data = await graphql<ThreadsMediaDataResponse>(query, { userID: userId, first: 10 })
      return data.data?.mediaData ? data : null
    } catch (error) {
      if (error instanceof ThreadsApiError && !(await fetchUser({ username }))) return null
      throw error
    }
  })

export const fetchUser = ({ username }: { username: string }) =>
  byUsername(username, async (userId) => {
    const data = await graphql<ThreadsUserProfileResponse>(QUERIES.USER_PROFILE, { userID: userId, showLinkedIGStats: false })
    return data.data?.user ? data : null
  })

// Their threads, replies, posts with photos or videos and reposts (the profile's tabs).
export const fetchUserThreads = ({ username }: { username: string }) => userFeed(username, QUERIES.USER_PROFILE_THREADS)
export const fetchUserReplies = ({ username }: { username: string }) => userFeed(username, QUERIES.USER_REPLIES)
export const fetchUserMedia = ({ username }: { username: string }) => userFeed(username, QUERIES.USER_MEDIA)
export const fetchUserReposts = ({ username }: { username: string }) => userFeed(username, QUERIES.USER_REPOSTS)

// Topics the user shows on their profile.
export const fetchUserInterests = ({ username }: { username: string }) =>
  byUsername(username, async (userId) => {
    const data = await graphql<ThreadsUserInterestsResponse>(QUERIES.USER_INTERESTS, {
      userID: userId,
      has_communities: true,
      has_favicons: false,
      has_founding_members: false,
      has_top_contributors: false,
    })
    return data.data?.user ? data : null
  })

// Links in the user's bio.
export const fetchUserLinks = ({ username }: { username: string }) =>
  byUsername(username, async (userId) => {
    const data = await graphql<ThreadsUserLinksResponse>(QUERIES.USER_LINKS, { userID: userId })
    return data.data?.user ? data : null
  })

export const fetchPostReplies = async ({ postId }: { postId: string }) => {
  const data = await graphql<ThreadsPostRepliesResponse>(QUERIES.THREAD_REPLIES, {
    postID: postId,
    first: 10,
  })
  return data.data?.media ? data : null
}

// Accepts a numeric post id or the code from a post URL (/@user/post/<code>), which is the
// id written in base 64. Returns null for anything else.
export const toPostId = (idOrCode: string) => {
  if (/^\d+$/.test(idOrCode)) return idOrCode
  return /^[A-Za-z0-9_-]{1,20}$/.test(idOrCode) ? shortcodeToId(idOrCode) : null
}

export const fetchPost = async ({ postId }: { postId: string }) => {
  const data = await graphql<ThreadsPostResponse>(QUERIES.POST, { postID: postId })
  return data.data?.media ? data : null
}

// The chain of posts above a reply, from the root post to its direct parent.
export const fetchPostParents = async ({ postId }: { postId: string }) => {
  const data = await graphql<ThreadsPostParentsResponse>(QUERIES.POST_PARENTS, {
    postID: postId,
  })
  return data.data?.media ? data : null
}

// Threads by other authors that a logged-out visitor sees below the post.
export const fetchPostRelated = async ({ postId }: { postId: string }) => {
  const data = await graphql<ThreadsPostRelatedResponse>(QUERIES.POST_RELATED, {
    postID: postId,
    isSEOVisit: false,
  })
  return data.data?.media ? data : null
}

// `search_surface` is null for https://www.threads.com/search?q=... and 'tags'
// for https://www.threads.com/tag/<tag>; `recent` picks the "Recent" tab over "Top".
// Logged out, each call returns a single page (about 10-20 threads, no cursor).
const searchPosts = (query: string, surface: 'tags' | null, recent: boolean) =>
  graphql<ThreadsSearchPostsResponse>(QUERIES.SEARCH_POSTS, {
    query,
    search_surface: surface,
    recent: recent ? 1 : 0,
  })

// Asks the given tabs in parallel. One failing tab is skipped; all failing throws.
const searchSources = async (query: string, sources: SearchSource[]): Promise<SearchResponses> => {
  const results = await Promise.allSettled(
    sources.map((source) => searchPosts(query, SEARCH_SOURCES[source].surface, SEARCH_SOURCES[source].recent)),
  )
  const failed = results.find((result) => result.status === 'rejected')
  if (failed && results.every((result) => result.status === 'rejected')) throw failed.reason

  return Object.fromEntries(results.flatMap((result, index) => (result.status === 'fulfilled' ? [[sources[index], result.value]] : [])))
}

const searchProfiles = (query: string, surface: 'tags' | null) =>
  graphql<ThreadsSearchProfilesResponse>(QUERIES.SEARCH_PROFILES, {
    query,
    search_surface: surface,
  })

// Threads matching a keyword (https://www.threads.com/search?q=<query>). With
// 'all', also the threads of the tag with that name, which are relevant too.
const KEYWORD_SOURCES: Record<SearchSort, SearchSource[]> = {
  all: ['top', 'tag_top', 'recent', 'tag_recent'],
  top: ['top'],
  recent: ['recent'],
}

export const fetchSearchPosts = ({ query, sort = 'all' }: { query: string; sort?: SearchSort }) =>
  searchSources(query.trim(), KEYWORD_SOURCES[sort])

// Profiles matching a keyword (the "Profiles" filter of the search page).
export const fetchSearchProfiles = ({ query }: { query: string }) => searchProfiles(query.trim(), null)

// Tag suggestions for a partial name (the composer and search autocomplete).
export const fetchSearchTags = ({ query }: { query: string }) =>
  graphql<ThreadsSearchTagsResponse>(QUERIES.SEARCH_TAGS, { query: query.trim().replace(/^#/, '') })

const normalizeTag = (tag: string) => tag.trim().replace(/^#/, '')

// Threads for a hashtag, as shown on https://www.threads.com/tag/<tag>.
const TAG_SOURCES: Record<SearchSort, SearchSource[]> = {
  all: ['tag_top', 'tag_recent'],
  top: ['tag_top'],
  recent: ['tag_recent'],
}

export const fetchTagThreads = ({ tag, sort = 'all' }: { tag: string; sort?: SearchSort }) =>
  searchSources(normalizeTag(tag), TAG_SOURCES[sort])

// Profiles matching the tag (the "Profiles" tab of the tag page).
export const fetchTagProfiles = ({ tag }: { tag: string }) => searchProfiles(normalizeTag(tag), 'tags')

// Whether Threads accepts the tag and flags it as sensitive.
export const fetchTagValidation = async ({ tag }: { tag: string }) => {
  const data = await graphql<ThreadsTagValidationResponse>(QUERIES.TAG_VALIDATE, {
    tag_name: normalizeTag(tag),
  })
  return data.data?.xdt_text_app_tags_validate ?? null
}

// Thread counts only appear in the tag page's <meta> tags ("otan · 682K threads",
// "1.1K recent threads · ..."). Threads leaves them out for tags with non-ASCII
// characters, so every value may be null.
export const fetchTagStats = async ({ tag }: { tag: string }) => {
  const response = await fetch(`${TAG_PAGE_URL}/${encodeURIComponent(normalizeTag(tag))}`, {
    // Without browser navigation headers Threads serves a shell page with no <meta> tags.
    headers: {
      'user-agent': USER_AGENT,
      accept: 'text/html',
      'accept-language': 'en-US,en;q=0.9',
      'sec-fetch-dest': 'document',
      'sec-fetch-mode': 'navigate',
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  if (!response.ok) return { total_threads: null, recent_threads: null }

  const html = await response.text()
  const meta = (property: string) => html.match(new RegExp(`<meta property="${property}" content="([^"]*)"`))?.[1] ?? ''

  return {
    total_threads: meta('og:title').match(/([\d.,]+[KMB]?) threads/)?.[1] ?? null,
    recent_threads: meta('og:description').match(/([\d.,]+[KMB]?) recent threads/)?.[1] ?? null,
  }
}

// Everything the tag page shows (mapped by mapTag).
export const fetchTag = async ({ tag, sort = 'all' }: { tag: string; sort?: SearchSort }) => {
  const name = normalizeTag(tag)
  const [threads, stats, validation] = await Promise.all([
    fetchTagThreads({ tag: name, sort }),
    // Stats and validation are extras: a failure there should not hide the threads.
    fetchTagStats({ tag: name }).catch(() => ({ total_threads: null, recent_threads: null })),
    fetchTagValidation({ tag: name }).catch(() => null),
  ])
  return { tag: name, threads, stats, validation }
}
