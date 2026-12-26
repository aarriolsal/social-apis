// Calls to /api/graphql, the endpoint the logged-out web uses when you scroll for
// more (more reels of a topic, more posts of a profile). It only needs what a page
// visit gives (see getSession in ./page), not a login. Note: /graphql/query, the
// endpoint of the logged-in app, answers 401 to logged-out clients.

import { rawData } from '@social-apis/core/server'
import { INSTAGRAM_BASE_URL, REQUEST_TIMEOUT_MS, USER_AGENT } from './consts'
import { getSession, InstagramApiError } from './client'

const APP_ID = '936619743392459'

export type GraphqlQuery = { name: string; docId: string }

// Logged-out pagination queries (doc ids from the web's JS bundles).
export const GRAPHQL_QUERIES = {
  POPULAR_PAGE: { name: 'PolarisLoggedOutPopularSearchPagePaginationQuery', docId: '30443181118616883' },
  POPULAR_CHAINING: { name: 'PolarisLoggedOutPopularSearchChainingReelModalQuery', docId: '29067414689606158' },
  POPULAR_CHAINING_PAGE: { name: 'PolarisLoggedOutPopularSearchChainingReelModalPaginationQuery', docId: '29140834122225138' },
  PROFILE_POSTS: { name: 'PolarisLoggedOutDesktopWWWProfilePostsTabContentQuery', docId: '29483846714553007' },
  // The profile's «Reels» tab (/<username>/reels/): only its reels, with plays; `after` goes on.
  PROFILE_REELS: { name: 'PolarisLoggedOutDesktopWWWProfileReelsTabContentQuery', docId: '30218390884417269' },
  // "Suggested for you" accounts of a profile.
  SIMILAR_ACCOUNTS: { name: 'PolarisAYMLFollowChainingListLoggedOutQuery', docId: '26772329349085526' },
  // The logged-out reel viewer: from one reel, more by its author, then by others.
  REELS_FEED: { name: 'PolarisLoggedOutDesktopWWWClipsContainerQuery', docId: '40730050106638418' },
  // The queries each page embeds, to ask directly when a page comes without its data.
  PROFILE: { name: 'PolarisLoggedOutDesktopWWWProfileRootContentQuery', docId: '27981003384861049' },
  POST: { name: 'PolarisLoggedOutDesktopWWWPostRootContentQuery', docId: '29422440010712451' },
  // More comments of a post, after those its page brings (logged out, by the post's id).
  POST_COMMENTS: { name: 'PolarisLoggedOutDesktopWWWPostCommentsPaginationQuery', docId: '29066632289630283' },
  POPULAR: { name: 'PolarisLoggedOutPopularSearchPageQuery', docId: '29596710216655517' },
  // Logged out it always answers "Rate limit exceeded" (see fetchLocation).
  LOCATION: { name: 'PolarisExploreLocationsContainerQuery', docId: '28572807415659320' },
} as const satisfies Record<string, GraphqlQuery>

type Session = Awaited<ReturnType<typeof getSession>>
type Answer<T> = { data?: T; errors?: { message?: string }[]; message?: string; require_login?: boolean }

const send = (query: GraphqlQuery, variables: Record<string, unknown>, session: Session) =>
  fetch(`${INSTAGRAM_BASE_URL}/api/graphql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': USER_AGENT,
      cookie: `csrftoken=${session.csrf}`,
      origin: INSTAGRAM_BASE_URL,
      referer: session.referer,
      'sec-fetch-site': 'same-origin',
      'x-csrftoken': session.csrf,
      'x-fb-friendly-name': query.name,
      'x-fb-lsd': session.lsd,
      'x-ig-app-id': APP_ID,
    },
    body: new URLSearchParams({
      lsd: session.lsd,
      doc_id: query.docId,
      variables: JSON.stringify(variables),
      fb_api_caller_class: 'RelayModern',
      fb_api_req_friendly_name: query.name,
      server_timestamps: 'true',
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

// Its answer as JSON, or null when it isn't (an error page).
const answerOf = async <T>(response: Response) => rawData<Answer<T> | null>(await response.json().catch(() => null))

// Asking to log in or to wait is said as such: trying again wouldn't help.
const throwIfRefused = (query: GraphqlQuery, response: Response, body: Answer<unknown> | null) => {
  if (response.status === 401 || body?.require_login) {
    throw new InstagramApiError(body?.message ?? 'Instagram asks to wait or log in', 'login_required')
  }
  const firstError = body?.errors?.[0]?.message
  if (response.status === 429 || (firstError && /rate limit/i.test(firstError))) {
    throw new InstagramApiError(`${query.name}: ${firstError ?? 'Rate limit exceeded'}`, 'rate_limited')
  }
}

const post = async <T>(query: GraphqlQuery, variables: Record<string, unknown>, bootstrapPath: string, retry: boolean): Promise<T> => {
  const session = await getSession(bootstrapPath, retry)
  const response = await send(query, variables, session)
  const body = await answerOf<T>(response)
  throwIfRefused(query, response, body)
  if (response.ok && body?.data) return body.data
  // An expired token: try once more with a new one.
  if (!retry) return post(query, variables, bootstrapPath, true)
  throw new InstagramApiError(`${query.name}: ${body?.errors?.[0]?.message ?? `HTTP ${response.status}`}`)
}

// `bootstrapPath`: page to visit for a session token if there is none yet
// (the page the query belongs to, which is usually cached already).
export const graphql = <T>(query: GraphqlQuery, variables: Record<string, unknown>, bootstrapPath: string) =>
  post<T>(query, variables, bootstrapPath, false)
