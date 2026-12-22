import {
  GRAPHQL_ENDPOINT,
  QUERIES,
  SESSION_BOOTSTRAP_URL,
  SESSION_TTL_MS,
  TAG_PAGE_URL,
  THREADS_APP_ID,
  USER_AGENT,
} from './consts';
import { IS_DEBUG } from './env';
import type { ThreadsQuery } from './queries';
import type {
  ThreadsGraphQLResponse,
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
} from './types';
import { mapTag, mapUserProfile } from './map';
import { SEARCH_SOURCES, type SearchResponses, type SearchSort, type SearchSource } from './search';

export class ThreadsApiError extends Error {
  constructor(message: string, readonly details?: unknown) {
    super(message);
    this.name = 'ThreadsApiError';
  }
}

// GraphQL error code Threads returns for "User not found" / "Media not found".
const THREADS_NOT_FOUND_CODE = 4630004;

type Session = { lsd: string; expiresAt: number };
let session: Session | null = null;

// Threads rejects GraphQL calls without a valid LSD token, so read the current
// one from a public page.
const getSession = async ({ force = false } = {}): Promise<Session> => {
  if (!force && session && session.expiresAt > Date.now()) return session;

  const response = await fetch(SESSION_BOOTSTRAP_URL, {
    headers: { 'user-agent': USER_AGENT },
  });
  if (!response.ok) {
    throw new ThreadsApiError(`Could not open a Threads session (HTTP ${response.status})`);
  }

  const html = await response.text();
  const lsd = html.match(/"LSD",\[\],\{"token":"([^"]+)"/)?.[1];
  if (!lsd) throw new ThreadsApiError('Could not find the LSD token in the Threads page');

  session = { lsd, expiresAt: Date.now() + SESSION_TTL_MS };
  return session;
};

const buildVariables = (query: ThreadsQuery, variables: Record<string, unknown>) => {
  const provided = Object.fromEntries(
    query.providers.map((name) => [`__relay_internal__pv__${name}relayprovider`, false])
  );
  return { ...provided, ...variables };
};

const fetchBase = async <T extends ThreadsGraphQLResponse>(
  query: ThreadsQuery,
  variables: Record<string, unknown>,
  { retry = true } = {}
): Promise<T> => {
  const { lsd } = await getSession();

  const body = new URLSearchParams({
    lsd,
    variables: JSON.stringify(buildVariables(query, variables)),
    doc_id: query.docId,
    fb_api_caller_class: 'RelayModern',
    fb_api_req_friendly_name: query.friendlyName,
    server_timestamps: 'true',
  });

  if (IS_DEBUG) console.info(`[threads] ${query.friendlyName}`, variables);

  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': USER_AGENT,
      'x-ig-app-id': THREADS_APP_ID,
      'x-fb-lsd': lsd,
      'x-fb-friendly-name': query.friendlyName,
      'sec-fetch-site': 'same-origin',
    },
    body,
  });

  let json: T;
  try {
    json = (await response.json()) as T;
  } catch {
    json = null as unknown as T;
  }

  // Threads reports unknown users/posts as an error; callers turn the empty data into a 404.
  if (json?.errors?.some((error) => error.code === THREADS_NOT_FOUND_CODE)) {
    return { ...json, data: null };
  }

  const failed = !response.ok || !json || (json.errors?.length && !json.data);
  if (failed) {
    // An expired LSD token is the most common cause: retry once with a new session.
    if (retry) {
      await getSession({ force: true });
      return fetchBase<T>(query, variables, { retry: false });
    }
    throw new ThreadsApiError(
      `Threads ${query.friendlyName} failed (HTTP ${response.status})`,
      json?.errors
    );
  }

  return json;
};

export const fetchUserIdByName = async ({ userName }: { userName: string }) => {
  const data = await fetchBase<ThreadsUserByUsernameResponse>(QUERIES.USER_BY_USERNAME, {
    username: userName,
  });
  return data.data?.user?.pk ?? null;
};

// For unknown users the feed queries fail with a generic error, so only then
// check whether the user exists to answer 404 instead of an upstream failure.
const userFeedOrNull = async (
  userId: string,
  load: () => Promise<ThreadsMediaDataResponse>
) => {
  try {
    const data = await load();
    return data.data?.mediaData ? data : null;
  } catch (error) {
    if (error instanceof ThreadsApiError && !(await fetchUserProfile({ userId }))) return null;
    throw error;
  }
};

const resolveUserId = async ({ userId, userName }: { userId?: string; userName?: string }) => {
  if (userId) return userId;
  if (userName) return fetchUserIdByName({ userName });
  return null;
};

export const fetchUserProfile = async ({
  userId,
  userName,
}: {
  userId?: string;
  userName?: string;
}) => {
  const id = await resolveUserId({ userId, userName });
  if (!id) return null;

  const data = await fetchBase<ThreadsUserProfileResponse>(QUERIES.USER_PROFILE, {
    userID: id,
    showLinkedIGStats: false,
  });

  return mapUserProfile(data);
};

export const fetchUserProfileThreads = async ({
  userId,
  userName,
  first = 10,
  after,
}: {
  userId?: string;
  userName?: string;
  first?: number;
  after?: string;
}) => {
  const id = await resolveUserId({ userId, userName });
  if (!id) return null;

  return userFeedOrNull(id, () =>
    fetchBase<ThreadsMediaDataResponse>(QUERIES.USER_PROFILE_THREADS, { userID: id, first, after })
  );
};

export const fetchUserReplies = async ({
  userId,
  userName,
  first = 10,
  after,
}: {
  userId?: string;
  userName?: string;
  first?: number;
  after?: string;
}) => {
  const id = await resolveUserId({ userId, userName });
  if (!id) return null;

  return userFeedOrNull(id, () =>
    fetchBase<ThreadsMediaDataResponse>(QUERIES.USER_REPLIES, { userID: id, first, after })
  );
};

export const fetchUserMedia = async ({ userId }: { userId: string }) =>
  userFeedOrNull(userId, () =>
    fetchBase<ThreadsMediaDataResponse>(QUERIES.USER_MEDIA, { userID: userId, first: 10 })
  );

export const fetchUserReposts = async ({ userId }: { userId: string }) =>
  userFeedOrNull(userId, () =>
    fetchBase<ThreadsMediaDataResponse>(QUERIES.USER_REPOSTS, { userID: userId, first: 10 })
  );

// Topics the user shows on their profile.
export const fetchUserInterests = async ({ userId }: { userId: string }) => {
  const data = await fetchBase<ThreadsUserInterestsResponse>(QUERIES.USER_INTERESTS, {
    userID: userId,
    has_communities: true,
    has_favicons: false,
    has_founding_members: false,
    has_top_contributors: false,
  });
  return data.data?.user ? data : null;
};

export const fetchUserLinks = async ({ userId }: { userId: string }) => {
  const data = await fetchBase<ThreadsUserLinksResponse>(QUERIES.USER_LINKS, { userID: userId });
  return data.data?.user ? data : null;
};

export const fetchPostReplies = async ({ postId }: { postId: string }) => {
  const data = await fetchBase<ThreadsPostRepliesResponse>(QUERIES.THREAD_REPLIES, {
    postID: postId,
    first: 10,
  });
  return data.data?.media ? data : null;
};

const SHORTCODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// Accepts a numeric post id or the code from a post URL (/@user/post/<code>),
// which is the id written in base 64. Returns null for anything else.
export const toPostId = (idOrCode: string) => {
  if (/^\d+$/.test(idOrCode)) return idOrCode;
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(idOrCode)) return null;

  let id = 0n;
  for (const char of idOrCode) id = id * 64n + BigInt(SHORTCODE_ALPHABET.indexOf(char));
  return id.toString();
};

export const fetchPost = async ({ postId }: { postId: string }) => {
  const data = await fetchBase<ThreadsPostResponse>(QUERIES.POST, { postID: postId });
  return data.data?.media ? data : null;
};

// The chain of posts above a reply, from the root post to its direct parent.
export const fetchPostParents = async ({ postId }: { postId: string }) => {
  const data = await fetchBase<ThreadsPostParentsResponse>(QUERIES.POST_PARENTS, {
    postID: postId,
  });
  return data.data?.media ? data : null;
};

// Threads by other authors that a logged-out visitor sees below the post.
export const fetchPostRelated = async ({ postId }: { postId: string }) => {
  const data = await fetchBase<ThreadsPostRelatedResponse>(QUERIES.POST_RELATED, {
    postID: postId,
    isSEOVisit: false,
  });
  return data.data?.media ? data : null;
};

// `search_surface` is null for https://www.threads.com/search?q=... and 'tags'
// for https://www.threads.com/tag/<tag>; `recent` picks the "Recent" tab over "Top".
// Logged out, each call returns a single page (about 10-20 threads, no cursor).
const searchPosts = (query: string, surface: 'tags' | null, recent: boolean) =>
  fetchBase<ThreadsSearchPostsResponse>(QUERIES.SEARCH_POSTS, {
    query,
    search_surface: surface,
    recent: recent ? 1 : 0,
  });

// Asks the given tabs in parallel. One failing tab is skipped; all failing throws.
const searchSources = async (query: string, sources: SearchSource[]): Promise<SearchResponses> => {
  const results = await Promise.allSettled(
    sources.map((source) => searchPosts(query, SEARCH_SOURCES[source].surface, SEARCH_SOURCES[source].recent))
  );
  const failed = results.find((result) => result.status === 'rejected');
  if (failed && results.every((result) => result.status === 'rejected')) throw failed.reason;

  return Object.fromEntries(
    results.flatMap((result, index) => (result.status === 'fulfilled' ? [[sources[index], result.value]] : []))
  );
};

const searchProfiles = (query: string, surface: 'tags' | null) =>
  fetchBase<ThreadsSearchProfilesResponse>(QUERIES.SEARCH_PROFILES, {
    query,
    search_surface: surface,
  });

// Threads matching a keyword (https://www.threads.com/search?q=<query>). With
// 'all', also the threads of the tag with that name, which are relevant too.
const KEYWORD_SOURCES: Record<SearchSort, SearchSource[]> = {
  all: ['top', 'tag_top', 'recent', 'tag_recent'],
  top: ['top'],
  recent: ['recent'],
};

export const fetchSearchPosts = ({ query, sort = 'all' }: { query: string; sort?: SearchSort }) =>
  searchSources(query.trim(), KEYWORD_SOURCES[sort]);

// Profiles matching a keyword (the "Profiles" filter of the search page).
export const fetchSearchProfiles = ({ query }: { query: string }) =>
  searchProfiles(query.trim(), null);

// Tag suggestions for a partial name (the composer and search autocomplete).
export const fetchSearchTags = ({ query }: { query: string }) =>
  fetchBase<ThreadsSearchTagsResponse>(QUERIES.SEARCH_TAGS, { query: query.trim().replace(/^#/, '') });

const normalizeTag = (tag: string) => tag.trim().replace(/^#/, '');

// Threads for a hashtag, as shown on https://www.threads.com/tag/<tag>.
const TAG_SOURCES: Record<SearchSort, SearchSource[]> = {
  all: ['tag_top', 'tag_recent'],
  top: ['tag_top'],
  recent: ['tag_recent'],
};

export const fetchTagThreads = ({ tag, sort = 'all' }: { tag: string; sort?: SearchSort }) =>
  searchSources(normalizeTag(tag), TAG_SOURCES[sort]);

// Profiles matching the tag (the "Profiles" tab of the tag page).
export const fetchTagProfiles = ({ tag }: { tag: string }) =>
  searchProfiles(normalizeTag(tag), 'tags');

// Whether Threads accepts the tag and flags it as sensitive.
export const fetchTagValidation = async ({ tag }: { tag: string }) => {
  const data = await fetchBase<ThreadsTagValidationResponse>(QUERIES.TAG_VALIDATE, {
    tag_name: normalizeTag(tag),
  });
  return data.data?.xdt_text_app_tags_validate ?? null;
};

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
  });
  if (!response.ok) return { total_threads: null, recent_threads: null };

  const html = await response.text();
  const meta = (property: string) =>
    html.match(new RegExp(`<meta property="${property}" content="([^"]*)"`))?.[1] ?? '';

  return {
    total_threads: meta('og:title').match(/([\d.,]+[KMB]?) threads/)?.[1] ?? null,
    recent_threads: meta('og:description').match(/([\d.,]+[KMB]?) recent threads/)?.[1] ?? null,
  };
};

// Everything the tag page shows, mapped to a compact shape.
export const fetchTag = async ({ tag, sort = 'all' }: { tag: string; sort?: SearchSort }) => {
  const name = normalizeTag(tag);
  const [threads, stats, validation] = await Promise.all([
    fetchTagThreads({ tag: name, sort }),
    // Stats and validation are extras: a failure there should not hide the threads.
    fetchTagStats({ tag: name }).catch(() => ({ total_threads: null, recent_threads: null })),
    fetchTagValidation({ tag: name }).catch(() => null),
  ]);

  return mapTag({ tag: name, threads, stats, validation });
};
