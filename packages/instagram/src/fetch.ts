import { rawData } from '@social-apis/core/server'
import { idToShortcode, shortcodeToId } from '@social-apis/core'
import { QUERIES } from './consts'
import { graphql, GRAPHQL_QUERIES, type GraphqlQuery } from './graphql'
import { fetchPage, type PageResults } from './client'
import type {
  Connection,
  IgChainingResult,
  IgLocationPostsResult,
  IgLocationResult,
  IgMedia,
  IgPopularResult,
  IgPostResult,
  IgProfileResult,
  IgReelsFeedResult,
  IgSimilarAccountsResult,
  IgCommentsResult,
} from './types'

export const USERNAME_PATTERN = /^[A-Za-z0-9._]{1,30}$/
export const CODE_PATTERN = /^[A-Za-z0-9_-]{5,}$/

const dataOf = <T>(results: PageResults, query: string) => rawData<T | null>(results[query]?.data ?? null)

// A page's embedded query result, or the same query asked to /api/graphql when the
// page came without it. Only GraphQL's answer decides that something does not exist:
// a page without data can also be Instagram limiting this IP (then GraphQL fails
// with InstagramApiError instead of returning null).
const pageQuery = async <T>({
  path,
  queryName,
  query,
  variables,
  found,
}: {
  path: string
  // The name of the query in the page's embedded results.
  queryName: string
  query: GraphqlQuery
  variables: Record<string, unknown>
  found: (data: T | null) => boolean
}): Promise<{ data: T | null; results: PageResults }> => {
  const results = await fetchPage(path)
  const embedded = dataOf<T>(results, queryName)
  if (found(embedded)) return { data: embedded, results }
  const data = await graphql<T>(query, variables, path)
  return { data: found(data) ? data : null, results: {} }
}

// Profile page (https://www.instagram.com/<username>/): the profile and its latest 12 posts.
export const fetchProfile = async ({ username }: { username: string }) => {
  const name = username.trim().replace(/^@/, '')
  if (!USERNAME_PATTERN.test(name)) return null

  const path = `/${name}/`
  const { data: profile, results } = await pageQuery<IgProfileResult>({
    path,
    queryName: QUERIES.PROFILE,
    query: GRAPHQL_QUERIES.PROFILE,
    variables: { username: name },
    found: (data) => Boolean(data?.xig_user_by_username),
  })
  if (!profile) return null

  let posts = dataOf<IgProfileResult>(results, QUERIES.PROFILE_POSTS)
  if (!posts) {
    // Asked separately: without them the profile still shows.
    posts = await graphql<IgProfileResult>(
      GRAPHQL_QUERIES.PROFILE_POSTS,
      { first: 12, username: name, __relay_internal__pv__PolarisSEOIsCrawlerrelayprovider: false },
      path,
    ).catch(() => null)
  }
  return { profile, posts }
}

// A post's code from its URL code (DhGSoV5DadM) or numeric id.
export const toShortcode = (codeOrId: string) => {
  const value = codeOrId.trim()
  if (/^\d+$/.test(value)) return idToShortcode(value)
  return CODE_PATTERN.test(value) ? value : null
}

// Post page (https://www.instagram.com/p/<code>/), also for reels.
export const fetchPost = async ({ code }: { code: string }) => {
  const shortcode = toShortcode(code)
  if (!shortcode) return null

  const { data } = await pageQuery<IgPostResult>({
    path: `/p/${shortcode}/`,
    queryName: QUERIES.POST,
    query: GRAPHQL_QUERIES.POST,
    variables: { media_id: shortcodeToId(shortcode) },
    found: (result) => Boolean(result?.xig_polaris_media?.if_not_gated_logged_out),
  })
  return data
}

// More comments of a post, 10 a page, after `after` (the post page's comments_cursor or a
// previous page's next_cursor).
export const fetchPostComments = async ({ code, after }: { code: string; after: string }) => {
  const shortcode = toShortcode(code)
  if (!shortcode) return null
  const data = await graphql<IgCommentsResult>(
    GRAPHQL_QUERIES.POST_COMMENTS,
    { after, first: 10, media_id: shortcodeToId(shortcode) },
    `/p/${shortcode}/`,
  )
  return data.xig_polaris_media?.comments_connection ?? null
}

// Keyword as it goes in the /popular/ URL: lowercase, words joined by hyphens.
export const popularSlug = (keyword: string) =>
  keyword
    .trim()
    .replace(/^#/, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')

// Most pages Instagram gives for a cursor; it stops on its own sooner (about 25 reels).
const MAX_EXTRA_PAGES = 4

// Follows a cursor with `next` until there are no more pages (or MAX_EXTRA_PAGES).
// `start`: the connection already loaded, to continue after it; null to also fetch the first page.
const followCursor = async (
  start: Connection<IgMedia> | null,
  next: (after: string | null) => Promise<Connection<IgMedia> | null | undefined>,
) => {
  const pages: Connection<IgMedia>[] = []
  let cursor: string | null = null
  if (start) {
    if (!start.page_info?.has_next_page || !start.page_info.end_cursor) return pages
    cursor = start.page_info.end_cursor
  }
  while (pages.length < MAX_EXTRA_PAGES) {
    const page = await next(cursor)
    if (!page) break
    pages.push(page)
    if (!page.page_info?.has_next_page || !page.page_info.end_cursor) break
    cursor = page.page_info.end_cursor
  }
  return pages
}

// Popular page (https://www.instagram.com/popular/<keyword>/): top reels for a keyword.
// The page has 12; the web loads the rest when you scroll (`pages`), and opening a
// reel chains through them with likes, comments and dates (`chaining`). Both are
// extras: if Instagram refuses them, `errors` says why and the 12 are still returned.
export const fetchPopular = async ({ keyword }: { keyword: string }) => {
  const slug = popularSlug(keyword)
  if (!slug || slug.includes('/')) return null

  const path = `/popular/${encodeURIComponent(slug)}/`
  const { data: page } = await pageQuery<IgPopularResult>({
    path,
    queryName: QUERIES.POPULAR,
    query: GRAPHQL_QUERIES.POPULAR,
    variables: {
      debug: null,
      include_description: true,
      include_featured_reel: false,
      include_media_accessibility_caption: false,
      include_post_date: false,
      include_reel_experience_fields: true,
      include_trending_pills: false,
      keyword: slug,
      media_count: 12,
      related_keywords_count: 10,
    },
    found: (data) => Boolean(data?.xig_logged_out_popular_search_media_info?.edges?.length),
  })
  const grid = page?.xig_logged_out_popular_search_media_info
  if (!page || !grid) return null

  const errors: string[] = []
  const tolerate = <T>(promise: Promise<T[]>) =>
    promise.catch((error: Error) => {
      errors.push(error.message)
      return [] as T[]
    })

  const firstReel = grid.edges?.[0]?.node.code
  const [pages, chaining] = await Promise.all([
    tolerate(
      followCursor(
        grid,
        async (after) =>
          (
            await graphql<IgPopularResult>(
              GRAPHQL_QUERIES.POPULAR_PAGE,
              {
                after,
                debug: null,
                include_media_accessibility_caption: false,
                include_post_date: false,
                include_reel_experience_fields: true,
                keyword: slug,
                media_count: 12,
              },
              path,
            )
          ).xig_logged_out_popular_search_media_info,
      ),
    ),
    firstReel
      ? tolerate(
          followCursor(null, async (after) => {
            const variables = { after, first: 12, is_mobile_layout: false, keyword: slug, shortcode: firstReel }
            const data = after
              ? await graphql<IgChainingResult>(GRAPHQL_QUERIES.POPULAR_CHAINING_PAGE, variables, path)
              : await graphql<IgChainingResult>(
                  GRAPHQL_QUERIES.POPULAR_CHAINING,
                  { ...variables, location_id: null, shared_entity_id: null, shid: null, user_id: null },
                  path,
                )
            return data.xig_logged_out_popular_search_reels_chaining_media_info
          }),
        )
      : Promise.resolve([]),
  ])

  return { page, pages, chaining, errors }
}

// More posts of a profile, after the 12 of its page (`after`: the cursor of the previous batch).
export const fetchProfilePosts = async ({ username, after }: { username: string; after: string }) => {
  const name = username.trim().replace(/^@/, '')
  if (!USERNAME_PATTERN.test(name)) return null

  const data = await graphql<IgProfileResult>(
    GRAPHQL_QUERIES.PROFILE_POSTS,
    { after, first: 12, username: name, __relay_internal__pv__PolarisSEOIsCrawlerrelayprovider: false },
    `/${name}/`,
  )
  return data.xig_user_by_username?.polaris_ordered_timeline_connection ?? null
}

// A profile's reels, 12 at a time: the first from its /reels/ page (or asked when the page
// comes without them), the next ones after `after`.
export const fetchProfileReels = async ({ username, after }: { username: string; after?: string | null }) => {
  const name = username.trim().replace(/^@/, '')
  if (!USERNAME_PATTERN.test(name)) return null
  const path = `/${name}/reels/`
  const variables = { first: 12, username: name }
  if (after) {
    const data = await graphql<IgProfileResult>(GRAPHQL_QUERIES.PROFILE_REELS, { ...variables, after }, path)
    return data.xig_user_by_username?.polaris_clips_connection ?? null
  }
  const { data } = await pageQuery<IgProfileResult>({
    path,
    queryName: QUERIES.PROFILE_REELS,
    query: GRAPHQL_QUERIES.PROFILE_REELS,
    variables,
    found: (result) => Boolean(result?.xig_user_by_username?.polaris_clips_connection),
  })
  return data?.xig_user_by_username?.polaris_clips_connection ?? null
}

// "Suggested for you" accounts of a profile (about 15). Needs the profile's numeric
// id, taken from its page (usually cached already).
export const fetchSimilarAccounts = async ({ username }: { username: string }) => {
  const data = await fetchProfile({ username })
  const user = data?.profile.xig_user_by_username
  if (!user) return null

  const result = await graphql<IgSimilarAccountsResult>(
    GRAPHQL_QUERIES.SIMILAR_ACCOUNTS,
    { owner_id: user.pk, first: 20 },
    `/${user.username}/`,
  )
  return { username: user.username, users: result.xdt_ayml_logged_out?.users ?? [] }
}

// Reels after one, as the logged-out reel viewer chains them: first more by the same
// author, then by others. In batches of 8; `after` continues a previous batch.
export const fetchRelatedReels = async ({ code, after }: { code: string; after?: string | null }) => {
  const shortcode = toShortcode(code)
  if (!shortcode) return null

  const data = await graphql<IgReelsFeedResult>(
    GRAPHQL_QUERIES.REELS_FEED,
    {
      after: after || null,
      before: null,
      chaining_mode: 'SAME_AUTHOR_UNCONNECTED_FALLBACK',
      clips_media_id: shortcodeToId(shortcode),
      first: 8,
      last: null,
    },
    `/p/${shortcode}/`,
  )
  const feed = data.xig_logged_out_reels_feed
  return feed ? { code: shortcode, feed } : null
}

export const LOCATION_ID_PATTERN = /^\d{1,20}$/

// Location page (https://www.instagram.com/explore/locations/<id>/): the place and its
// top posts (those the page has: logged out, /api/graphql answers "Rate limit exceeded"
// to every location query, so there is no paging. Still, a page without data is asked
// there: that gives 503 "try later" instead of a false "not found").
export const fetchLocation = async ({ id }: { id: string }) => {
  if (!LOCATION_ID_PATTERN.test(id)) return null

  const path = `/explore/locations/${id}/`
  const { data: info, results } = await pageQuery<IgLocationResult>({
    path,
    queryName: QUERIES.LOCATION,
    query: GRAPHQL_QUERIES.LOCATION,
    variables: { location_id_str: id, show_nearby: false },
    found: (data) => Boolean(data?.xdt_location_get_web_info?.native_location_data?.location_info?.name),
  })
  if (!info) return null

  return { info, posts: dataOf<IgLocationPostsResult>(results, QUERIES.LOCATION_POSTS) }
}
