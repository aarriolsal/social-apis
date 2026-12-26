import { entriesOf } from '@social-apis/core'
import type { SearchResponses, SearchSource } from './search'
import type {
  ImageCandidate,
  MediaItem,
  Post,
  ThreadItems,
  ThreadsMediaDataResponse,
  ThreadsPostParentsResponse,
  ThreadsPostRelatedResponse,
  ThreadsPostRepliesResponse,
  ThreadsPostResponse,
  ThreadsSearchPostsResponse,
  ThreadsSearchProfilesResponse,
  ThreadsSearchTagsResponse,
  ThreadsUserInterestsResponse,
  ThreadsUserLinksResponse,
  ThreadsUserProfileResponse,
} from './types'

export const mapUserProfile = (rawResponse: ThreadsUserProfileResponse) => {
  const userApiResponse = rawResponse?.data?.user
  if (!userApiResponse) return null

  const {
    username,
    is_verified,
    biography,
    follower_count,
    bio_links,
    pk: id,
    full_name,
    hd_profile_pic_versions,
    profile_pic_url,
  } = userApiResponse

  const profile_pics = [
    {
      height: 150,
      width: 150,
      url: profile_pic_url,
    },
    ...(hd_profile_pic_versions ?? []),
  ]

  return {
    id,
    username,
    is_verified,
    biography,
    follower_count,
    bio_links: bio_links ?? [],
    full_name,
    profile_pics,
  }
}

const THREADS_POST_URL = 'https://www.threads.com'

const MEDIA_TYPES: Record<number, 'image' | 'video'> = { 1: 'image', 2: 'video' }

// Picks the largest image candidate (Threads lists them largest first, but do not rely on it).
const largestImage = (media: MediaItem) =>
  (media.image_versions2?.candidates ?? []).reduce<ImageCandidate | null>(
    (best, candidate) => (!best || candidate.width > best.width ? candidate : best),
    null,
  )

const mapMediaItem = (media: MediaItem) => {
  const image = largestImage(media)
  const video = media.video_versions?.[0]
  const type = video ? 'video' : (MEDIA_TYPES[media.media_type] ?? (image ? 'image' : null))
  if (!type) return null

  return {
    type,
    url: video?.url ?? image?.url ?? null,
    thumbnail_url: video ? (image?.url ?? null) : null,
    width: media.original_width ?? image?.width ?? null,
    height: media.original_height ?? image?.height ?? null,
  }
}

const mapMedia = (post: Post) => {
  const items = post.carousel_media?.length ? post.carousel_media : [post]
  return items.map(mapMediaItem).filter((item) => item !== null)
}

export const mapPost = (post: Post) => {
  const info = post.text_post_app_info
  const link = info?.link_preview_attachment

  return {
    id: post.pk,
    code: post.code,
    url: post.permalink ?? `${THREADS_POST_URL}/@${post.user.username}/post/${post.code}`,
    text: post.caption?.text ?? '',
    created_at: new Date(post.taken_at * 1000).toISOString(),
    language: post.detected_language ?? null,
    author: {
      id: post.user.pk,
      username: post.user.username,
      is_verified: post.user.is_verified,
      profile_pic_url: post.user.profile_pic_url,
    },
    likes: post.like_count ?? 0,
    replies: info?.direct_reply_count ?? 0,
    reposts: info?.repost_count ?? 0,
    quotes: info?.quote_count ?? 0,
    shares: info?.reshare_count ?? 0,
    media: mapMedia(post),
    link: link ? { url: link.raw_url ?? link.url, title: link.title ?? null, image_url: link.image_url ?? null } : null,
  }
}

// A search result is a chain of posts: the last one matches the query and the
// previous ones are the posts it replies to.
const mapSearchThread = ({ thread_items }: ThreadItems) => {
  const posts = thread_items.map(({ post }) => mapPost(post))
  const post = posts.at(-1)
  if (!post) return null
  return { ...post, in_reply_to: posts.at(-2) ?? null }
}

// A profile feed item is the author's own thread: the first post and the
// posts the author chained below it.
const mapProfileThread = ({ thread_items }: ThreadItems) => {
  const [first, ...rest] = thread_items.map(({ post }) => mapPost(post))
  if (!first) return null
  return { ...first, continuation: rest }
}

const notNull = <T>(value: T | null): value is T => value !== null

const mapSearchThreads = (response: ThreadsSearchPostsResponse) =>
  (response.data?.searchResults?.edges ?? []).map(({ node }) => mapSearchThread(node.thread)).filter(notNull)

// Merges the tabs in the order given (the first one ranks first), dropping
// repeated threads; `found_in` says which tabs each thread came from.
const mergeSearchThreads = (responses: SearchResponses) => {
  const byId = new Map<string, NonNullable<ReturnType<typeof mapSearchThread>> & { found_in: SearchSource[] }>()
  const counts: Partial<Record<SearchSource, number>> = {}

  for (const [source, response] of entriesOf(responses)) {
    if (!response) continue
    const threads = mapSearchThreads(response)
    counts[source] = threads.length
    for (const thread of threads) {
      const existing = byId.get(thread.id)
      if (existing) existing.found_in.push(source)
      else byId.set(thread.id, { ...thread, found_in: [source] })
    }
  }

  return { sources: counts, threads: [...byId.values()] }
}

const mapProfiles = (response: ThreadsSearchProfilesResponse) =>
  (response.data?.searchResults?.edges ?? []).map(({ node }) => ({
    id: node.pk,
    username: node.username,
    full_name: node.full_name,
    biography: node.biography ?? '',
    is_verified: node.is_verified,
    profile_pic_url: node.profile_pic_url,
    url: `${THREADS_POST_URL}/@${node.username}`,
  }))

export const mapTag = ({
  tag,
  threads,
  stats,
  validation,
}: {
  tag: string
  threads: SearchResponses
  stats: { total_threads: string | null; recent_threads: string | null }
  validation: { is_valid: boolean; is_sensitive: boolean } | null
}) => ({
  tag,
  url: `${THREADS_POST_URL}/tag/${encodeURIComponent(tag)}`,
  total_threads: stats.total_threads,
  recent_threads: stats.recent_threads,
  is_valid: validation?.is_valid ?? null,
  is_sensitive: validation?.is_sensitive ?? null,
  ...mergeSearchThreads(threads),
})

export const mapTagProfiles = ({ tag, response }: { tag: string; response: ThreadsSearchProfilesResponse }) => ({
  tag: tag.trim().replace(/^#/, ''),
  profiles: mapProfiles(response),
})

export const mapSearchPosts = ({ query, responses }: { query: string; responses: SearchResponses }) => ({
  query,
  ...mergeSearchThreads(responses),
})

export const mapSearchProfiles = ({ query, response }: { query: string; response: ThreadsSearchProfilesResponse }) => ({
  query,
  profiles: mapProfiles(response),
})

export const mapPostResponse = (response: ThreadsPostResponse) => {
  const media = response.data?.media
  return media ? mapPost(media) : null
}

export const mapPostParents = ({ postId, response }: { postId: string; response: ThreadsPostParentsResponse }) => {
  const info = response.data?.media?.text_post_app_info
  return {
    post_id: postId,
    reply_level: info?.reply_level ?? 0,
    // From the root post down to the direct parent.
    parents: (info?.containing_thread?.posts?.edges ?? []).map(({ node }) => mapPost(node)),
  }
}

export const mapPostRelated = ({ postId, response }: { postId: string; response: ThreadsPostRelatedResponse }) => ({
  post_id: postId,
  related: (response.data?.media?.logged_out_related_threads ?? []).map(mapSearchThread).filter(notNull),
})

export const mapUserMedia = ({ username, response }: { username: string; response: ThreadsMediaDataResponse }) => ({
  username,
  threads: (response.data?.mediaData?.edges ?? []).map(({ node }) => mapProfileThread(node)).filter(notNull),
})

export const mapUserReposts = ({ username, response }: { username: string; response: ThreadsMediaDataResponse }) => ({
  username,
  reposts: (response.data?.mediaData?.edges ?? [])
    .map(({ node }) => {
      // The feed item is a wrapper owned by the reposter; the original is in share_info.
      const wrapper = node.thread_items[0]?.post
      const original = wrapper?.text_post_app_info?.share_info?.reposted_post
      if (!wrapper || !original) return null
      return { reposted_at: new Date(wrapper.taken_at * 1000).toISOString(), post: mapPost(original) }
    })
    .filter(notNull),
})

export const mapUserInterests = (response: ThreadsUserInterestsResponse) => {
  const user = response.data?.user
  return {
    user_id: user?.pk ?? null,
    interests: (user?.profile_tags?.edges ?? []).map(({ node }) => ({
      id: node.id,
      name: node.name,
      display_name: node.display_name,
      cluster: node.tag_cluster_name ?? null,
      is_community: node.is_community,
      url: `${THREADS_POST_URL}/tag/${encodeURIComponent(node.name)}`,
    })),
  }
}

export const mapUserLinks = (response: ThreadsUserLinksResponse) => {
  const user = response.data?.user
  return {
    user_id: user?.pk ?? null,
    links: (user?.bio_links ?? []).map((link) => ({
      url: link.url,
      title: link.title || null,
      is_verified: link.is_verified,
    })),
  }
}

export const mapUserThreads = ({ username, response }: { username: string; response: ThreadsMediaDataResponse }) => ({
  username,
  threads: (response.data?.mediaData?.edges ?? []).map(({ node }) => mapProfileThread(node)).filter(notNull),
})

// Each item of the "Replies" tab is the parent chain followed by the user's reply.
export const mapUserReplies = ({ username, response }: { username: string; response: ThreadsMediaDataResponse }) => ({
  username,
  replies: (response.data?.mediaData?.edges ?? []).map(({ node }) => mapSearchThread(node)).filter(notNull),
})

export const mapPostReplies = ({ postId, response }: { postId: string; response: ThreadsPostRepliesResponse }) => ({
  post_id: postId,
  replies: (response.data?.media?.text_post_app_info?.direct_replies?.edges ?? [])
    .map(({ node }) => {
      const [first, ...rest] = node.posts.edges.map((edge) => mapPost(edge.node))
      return first ? { ...first, continuation: rest } : null
    })
    .filter(notNull),
})

export const mapSearchTags = ({ query, response }: { query: string; response: ThreadsSearchTagsResponse }) => ({
  query,
  tags: (response.data?.xdt_text_app_tags_search?.edges ?? []).map(({ node }) => ({
    id: node.entity.id,
    name: node.entity.display_text,
    url: `${THREADS_POST_URL}/tag/${encodeURIComponent(node.entity.display_text)}`,
  })),
})
