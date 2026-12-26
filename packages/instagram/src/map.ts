import { keysOf, required } from '@social-apis/core'
import type { ThreadsProfileSummary } from '@social-apis/threads/apiTypes'
import { INSTAGRAM_BASE_URL } from './consts'
import type {
  Connection,
  IgComment,
  IgLocationPostsResult,
  IgLocationResult,
  IgMedia,
  IgPopularResult,
  IgPostResult,
  IgUser,
  IgUserRef,
  ImageCandidate,
} from './types'

const nodes = <T>(connection: Connection<T> | null | undefined) => (connection?.edges ?? []).map(({ node }) => node)

const nextCursor = (connection: Connection<unknown> | null | undefined) =>
  connection?.page_info?.has_next_page ? (connection.page_info.end_cursor ?? null) : null

// `base` with the fields `extra` knows (not null or undefined): merging doesn't erase known values.
const fill = <T extends object>(base: T, extra: T): T => {
  const merged = { ...base }
  for (const key of keysOf(extra)) if (extra[key] != null) merged[key] = extra[key]
  return merged
}

const largest = (candidates: ImageCandidate[] = []) =>
  candidates.reduce<ImageCandidate | null>((best, item) => (!best || (item.width ?? 0) > (best.width ?? 0) ? item : best), null)

const isoDate = (seconds?: number) => (seconds ? new Date(seconds * 1000).toISOString() : null)

const MEDIA_KIND: Record<number, 'image' | 'video' | 'carousel'> = { 1: 'image', 2: 'video', 8: 'carousel' }

// One photo or video, in the same shape as the Threads API's media items.
const mapMediaItem = (media: IgMedia) => {
  const image = largest(media.image_versions2?.candidates)
  const video = media.video_versions?.[0]
  const picture = image?.url ?? media.display_uri ?? null
  return {
    type: video ? ('video' as const) : ('image' as const),
    url: video?.url ?? picture,
    thumbnail_url: video ? picture : null,
    width: media.original_width ?? image?.width ?? null,
    height: media.original_height ?? image?.height ?? null,
  }
}

const mapUserRef = (user: IgUserRef | null | undefined) =>
  user
    ? {
        id: user.pk ?? user.id ?? null,
        username: user.username,
        full_name: user.full_name ?? null,
        is_verified: user.is_verified ?? false,
        profile_pic_url: user.profile_pic_url ?? null,
      }
    : null

// Fields every post has wherever it appears (grid, popular page, post page).
// Grid items come without counts or date: those are null.
export const mapMedia = (media: IgMedia) => {
  const kind = MEDIA_KIND[media.media_type ?? 0] ?? (media.video_versions?.length ? 'video' : 'image')
  const hidden = media.like_and_view_counts_disabled === true
  return {
    id: media.pk,
    code: media.code,
    url: `${INSTAGRAM_BASE_URL}/${media.product_type === 'clips' ? 'reel' : 'p'}/${media.code}/`,
    kind,
    is_reel: media.product_type === 'clips',
    caption: media.caption?.text ?? '',
    created_at: isoDate(media.taken_at),
    likes: hidden ? null : (media.like_count ?? null),
    comments: media.comment_count ?? null,
    plays: hidden ? null : (media.play_count ?? null),
    author: mapUserRef(media.user),
    thumbnail_url: media.display_uri ?? largest(media.image_versions2?.candidates)?.url ?? null,
    // Full-size items; empty for grid items, which only carry the thumbnail.
    media: media.carousel_media?.map(mapMediaItem) ?? (media.image_versions2 || media.video_versions ? [mapMediaItem(media)] : []),
  }
}

export const mapProfile = ({
  profile,
  posts,
}: {
  profile: { xig_user_by_username?: IgUser | null }
  posts: { xig_user_by_username?: IgUser | null } | null
}) => {
  const user = required(profile.xig_user_by_username, 'xig_user_by_username')
  const timeline = posts?.xig_user_by_username?.polaris_ordered_timeline_connection ?? user.polaris_ordered_timeline_connection

  return {
    id: user.pk,
    username: user.username,
    full_name: user.full_name ?? '',
    biography: user.biography ?? '',
    profile_pic_url: user.profile_pic_url ?? null,
    is_verified: user.is_verified ?? false,
    is_private: user.is_private ?? false,
    url: `${INSTAGRAM_BASE_URL}/${user.username}/`,
    followers: user.follower_count ?? null,
    following: user.following_count ?? null,
    pronouns: user.pronouns ?? [],
    // The Facebook page also comes as an empty link; it is in `facebook_page`.
    links: (user.bio_links ?? []).filter((link) => link.url).map((link) => ({ title: link.title || null, url: link.url })),
    facebook_page: user.linked_fb_info?.linked_fb_page ?? null,
    threads_username: user.show_text_post_app_badge ? (user.text_post_app_badge_label ?? user.username) : null,
    highlights: nodes(user.lox_highlights_connection).map((highlight) => ({
      id: highlight.id,
      title: highlight.title,
      cover_url: highlight.cover_media_cropped_thumbnail_url ?? null,
    })),
    // The latest 12; the rest via /users/:username/posts?after=<posts_cursor>.
    posts: nodes(timeline).map(mapMedia),
    posts_cursor: nextCursor(timeline),
  }
}

export const mapProfileReels = ({ username, connection }: { username: string; connection: Connection<IgMedia> }) => ({
  username,
  reels: nodes(connection).map(mapMedia),
  next_cursor: nextCursor(connection),
})

export const mapProfilePosts = ({ username, connection }: { username: string; connection: Connection<IgMedia> }) => ({
  username,
  posts: nodes(connection).map(mapMedia),
  // null when there are no more.
  next_cursor: nextCursor(connection),
})

const mapComment = (comment: IgComment) => ({
  id: comment.pk,
  text: comment.text ?? '',
  // Instagram's own copy of the GIF first (the Giphy one is another site).
  gif_url:
    comment.giphy_media_info?.first_party_cdn_proxied_images?.fixed_height?.url ??
    comment.giphy_media_info?.images?.fixed_height?.url ??
    null,
  created_at: isoDate(comment.created_at),
  likes: comment.comment_like_count ?? 0,
  replies: comment.child_comment_count ?? 0,
  author: mapUserRef(comment.user),
})

export const mapPostComments = (connection: Connection<IgComment>) => ({
  comments: nodes(connection).map(mapComment),
  next_cursor: nextCursor(connection),
})

const locationUrl = (id: string, slug?: string | null) => `${INSTAGRAM_BASE_URL}/explore/locations/${id}/${slug ? `${slug}/` : ''}`

// People tagged in a post, on it or on any photo of a carousel, each once.
const taggedUsers = (media: IgMedia) => {
  const byUsername = new Map<string, NonNullable<ReturnType<typeof mapUserRef>>>()
  for (const item of [media, ...(media.carousel_media ?? [])]) {
    for (const tag of item.usertags?.in ?? []) {
      const user = mapUserRef(tag.user)
      if (user && !byUsername.has(user.username)) byUsername.set(user.username, user)
    }
  }
  return [...byUsername.values()]
}

export const mapPost = (data: IgPostResult) => {
  const post = required(data.xig_polaris_media, 'xig_polaris_media')
  const media = required(post.if_not_gated_logged_out, 'xig_polaris_media.if_not_gated_logged_out')
  const audio = media.clips_metadata?.music_info?.music_asset_info
  const sound = media.clips_metadata?.original_sound_info

  return {
    ...mapMedia(media),
    alt_text: media.accessibility_caption ?? null,
    location:
      media.location?.pk != null && media.location.name
        ? {
            id: String(media.location.pk),
            name: media.location.name,
            lat: media.location.lat ?? null,
            lng: media.location.lng ?? null,
            url: locationUrl(String(media.location.pk)),
          }
        : null,
    tagged: taggedUsers(media),
    // Other accounts that published it together with the author (collabs).
    coauthors: (media.coauthor_producers ?? [])
      .map(mapUserRef)
      .filter((user): user is NonNullable<typeof user> => user != null && user.username !== media.user?.username),
    audio: audio?.title
      ? { title: audio.title, artist: audio.display_artist ?? null }
      : sound?.original_audio_title
        ? { title: sound.original_audio_title, artist: sound.ig_artist?.username ?? null }
        : null,
    topics: (media.related_topic_pills ?? []).map((topic) => ({ id: topic.topic_id, name: topic.topic_name })),
    // About the first 10; logged out there is no "load more".
    comment_list: nodes(post.comments_connection).map(mapComment),
    // The rest: /posts/:code/comments?after=<comments_cursor>.
    comments_cursor: nextCursor(post.comments_connection),
    author_posts: nodes(media.user?.polaris_ordered_timeline_connection)
      .filter((post) => post.code !== media.code)
      .map(mapMedia),
  }
}

export type PopularData = {
  page: IgPopularResult
  pages: Connection<IgMedia>[]
  chaining: Connection<IgMedia>[]
  errors: string[]
}

// Grid reels (page and `pages`, with play counts) first, then the ones only seen in the
// reel chain; every reel gets the fields either source knows (the chain has likes,
// comments and dates).
const mergeReels = ({ page, pages, chaining }: PopularData) => {
  const byCode = new Map<string, IgMedia>()
  const add = (media: IgMedia) => {
    const existing = byCode.get(media.code)
    byCode.set(media.code, existing ? fill(existing, media) : media)
  }
  for (const connection of [page.xig_logged_out_popular_search_media_info, ...pages]) nodes(connection).forEach(add)
  for (const media of chaining.flatMap((connection) => nodes(connection))) {
    // The chain repeats grid reels with more fields: keep the grid's but fill the gaps.
    const existing = byCode.get(media.code)
    byCode.set(media.code, existing ? fill(media, existing) : media)
  }
  return [...byCode.values()]
}

export const mapPopular = ({ keyword, data }: { keyword: string; data: PopularData }) => {
  const description = data.page.popular_search_keyword_description
  return {
    keyword,
    url: `${INSTAGRAM_BASE_URL}/popular/${encodeURIComponent(keyword)}/`,
    description: description?.plain_text
      ? {
          // Instagram sends the paragraph breaks escaped ("\\n").
          text: description.plain_text.replace(/\\n/g, '\n').trim(),
          sources: description.source_uris ?? [],
        }
      : null,
    reels: mergeReels(data).map(mapMedia),
    // Set when Instagram refused the extra pages: then only the first 12 reels are here.
    incomplete: data.errors.length ? data.errors : null,
    related: nodes(data.page.popular_search_related_keywords_connection).map((item) => ({
      keyword: item.query_text,
      label: item.display_name || item.query_text,
    })),
  }
}

// Profiles found through Threads' search (see ./search), linked to Instagram.
export const mapSearchUsers = ({ query, profiles }: { query: string; profiles: ThreadsProfileSummary[] }) => ({
  query,
  source: 'threads' as const,
  profiles: profiles.map((profile) => ({
    username: profile.username,
    full_name: profile.full_name,
    biography: profile.biography,
    is_verified: profile.is_verified,
    profile_pic_url: profile.profile_pic_url,
    url: `${INSTAGRAM_BASE_URL}/${profile.username}/`,
    threads_url: profile.url,
  })),
})

export const mapSimilarAccounts = ({ username, users }: { username: string; users: IgUserRef[] }) => ({
  username,
  accounts: users.flatMap((user) => {
    const ref = mapUserRef(user)
    return ref ? [{ ...ref, url: `${INSTAGRAM_BASE_URL}/${user.username}/` }] : []
  }),
})

export const mapRelatedReels = ({ code, feed }: { code: string; feed: Connection<IgMedia> }) => ({
  code,
  // The feed can start with the reel itself.
  reels: nodes(feed)
    .filter((media) => media.code !== code)
    .map(mapMedia),
  // null when there are no more.
  next_cursor: nextCursor(feed),
})

export const mapLocation = ({ info, posts }: { info: IgLocationResult; posts: IgLocationPostsResult | null }) => {
  const place = required(info.xdt_location_get_web_info?.native_location_data?.location_info, 'xdt_location_get_web_info…location_info')
  const timeline = posts?.xdt_location_get_web_info_tab
  return {
    id: String(place.location_id),
    name: place.name,
    category: place.category || null,
    posts_count: place.media_count ?? null,
    lat: place.lat ?? null,
    lng: place.lng ?? null,
    address: place.location_address || null,
    city: place.location_city || null,
    zip: place.location_zip || null,
    phone: place.phone || null,
    website: place.website || null,
    url: locationUrl(String(place.location_id), place.slug),
    // Its top posts (about 15; logged out there are no more).
    posts: nodes(timeline).map(mapMedia),
  }
}
