import { X_BASE_URL } from './consts'
import { placeNames } from './places'
import type {
  XArticle,
  XArticleData,
  XBroadcast,
  XLiveStream,
  XNbaScheduleData,
  XNbaTeamsData,
  XNflScheduleData,
  XNflStandingsData,
  XSpaceData,
  XCard,
  XCommunityData,
  XCommunityPostsData,
  XCommunityResult,
  XMediaEntity,
  XTimeline,
  XTimelineData,
  XTimelineInstruction,
  XTweetData,
  XTweetDetailData,
  XTweetResult,
  XUrlEntity,
  XUserData,
  XUserPostsData,
  XUserResult,
} from './types'
import { TRENDING_CATEGORIES } from './categories'

const isoDate = (ms?: number) => (ms ? new Date(ms).toISOString() : null)

const toNumber = (value?: string | number | null) => {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

const decodeEntities = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')

// t.co links back to their real address.
const expandUrls = (text: string, urls: XUrlEntity[] = []) =>
  urls.reduce((result, entity) => (entity.expanded_url ? result.split(entity.url).join(entity.expanded_url) : result), text)

// Profile pictures come in 48px ("_normal"); 400px is the size the web shows.
const largeAvatar = (url?: string) => url?.replace(/_normal(\.\w+)$/, '_400x400$1') ?? null

export const mapUserRef = (user: XUserResult | null | undefined) => {
  const username = user?.core?.screen_name ?? user?.legacy?.screen_name
  return user && username
    ? {
        id: user.rest_id,
        username,
        name: user.core?.name ?? user.legacy?.name ?? username,
        avatar_url: largeAvatar(user.avatar?.image_url ?? user.legacy?.profile_image_url_https),
        is_verified: user.verification?.is_blue_verified ?? user.is_blue_verified ?? user.legacy?.verified ?? false,
      }
    : null
}

// A profile in a list (search results): who it is, its bio and followers.
export const mapUserSummary = (user: XUserResult) => ({
  ...mapUserRef(user)!,
  bio: decodeEntities(
    expandUrls(user.profile_bio?.description ?? user.legacy?.description ?? '', user.profile_bio?.entities?.description?.urls),
  ),
  followers: user.relationship_counts?.followers ?? user.legacy?.followers_count ?? null,
})

export const mapUser = (data: XUserData) => {
  const user = data.user_result_by_screen_name!.result!
  const entities = user.profile_bio?.entities
  const website = entities?.url?.urls?.[0]
  return {
    ...mapUserRef(user)!,
    url: `${X_BASE_URL}/${user.core!.screen_name}`,
    bio: decodeEntities(expandUrls(user.profile_bio?.description ?? '', entities?.description?.urls)),
    website: website
      ? { url: website.expanded_url ?? website.url, label: website.display_url ?? website.expanded_url ?? website.url }
      : null,
    location: user.location?.location || null,
    banner_url: user.banner?.image_url ? `${user.banner.image_url}/1500x500` : null,
    followers: user.relationship_counts?.followers ?? null,
    following: user.relationship_counts?.following ?? null,
    posts_count: user.tweet_counts?.tweets ?? null,
    media_count: user.tweet_counts?.media_tweets ?? null,
    created_at: isoDate(user.core?.created_at_ms),
    // Business, Government... (gold and grey checks); null for the blue one.
    verified_type: user.verification?.verified_type ?? null,
    is_protected: user.privacy?.protected ?? false,
    category: user.professional?.category?.[0]?.name ?? null,
  }
}

// A photo or video, in the same shape as the other networks' media items.
const mapMedia = (media: XMediaEntity) => {
  const video = (media.video_info?.variants ?? [])
    .filter((variant) => variant.content_type === 'video/mp4')
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]
  const isVideo = media.type === 'video' || media.type === 'animated_gif'
  const picture = `${media.media_url_https}?name=large`
  return {
    type: isVideo ? ('video' as const) : ('image' as const),
    url: isVideo ? (video?.url ?? null) : picture,
    thumbnail_url: isVideo ? picture : null,
    width: media.original_info?.width ?? null,
    height: media.original_info?.height ?? null,
    alt_text: media.ext_alt_text || null,
    is_gif: media.type === 'animated_gif',
    duration_seconds: media.video_info?.duration_millis ? Math.round(media.video_info.duration_millis / 1000) : null,
  }
}

const CARD_IMAGES = ['photo_image_full_size_large', 'summary_photo_image_large', 'thumbnail_image_large', 'thumbnail_image']

// The preview of a shared link.
const mapCard = (card: XCard | null | undefined, urls: XUrlEntity[] = []) => {
  const values = new Map((card?.legacy?.binding_values ?? []).map((binding) => [binding.key, binding.value]))
  const link = values.get('card_url')?.string_value ?? card?.legacy?.url
  if (!link) return null
  const image = CARD_IMAGES.map((key) => values.get(key)?.image_value).find(Boolean)
  return {
    url: urls.find((entity) => entity.url === link)?.expanded_url ?? link,
    title: values.get('title')?.string_value ?? null,
    description: values.get('description')?.string_value ?? null,
    domain: values.get('vanity_url')?.string_value ?? values.get('domain')?.string_value ?? null,
    image_url: image?.url ?? null,
  }
}

const articleSummary = (article: XArticle | null | undefined) =>
  article?.title
    ? {
        id: article.rest_id ?? null,
        title: article.title,
        preview: article.preview_text ?? null,
        cover_url: article.cover_media_results?.result?.media_info?.original_img_url ?? null,
      }
    : null

// The tweet itself, unwrapping TweetWithVisibilityResults; null for deleted or
// unavailable ones (tombstones).
export const unwrapTweet = (result: XTweetResult | null | undefined): XTweetResult | null => {
  if (!result) return null
  if (result.__typename === 'TweetWithVisibilityResults') return unwrapTweet(result.tweet)
  return result.__typename === 'Tweet' || (!result.__typename && (result.details || result.legacy?.full_text)) ? result : null
}

const tweetText = (tweet: XTweetResult) => {
  const note = tweet.note_tweet?.note_tweet_results?.result?.text
  let text = note ?? tweet.details?.full_text ?? tweet.legacy?.full_text ?? ''
  // Without the @replies at the start and the media link at the end. The indices are in
  // code points of the text as sent, still escaped ("&amp;" counts 5): checked against
  // real posts, so entities are decoded after cutting.
  const range = tweet.details?.display_text_range ?? tweet.legacy?.display_text_range
  if (!note && range) text = Array.from(text).slice(range[0], range[1]).join('')
  // The link at the end of a post with photos or videos (theirs: some answers come without the
  // range that leaves it out) or with a card (shown as the card) is left out before the links
  // are expanded.
  const media = tweet.media_entities2 ?? tweet.legacy?.extended_entities?.media ?? tweet.legacy?.entities?.media ?? []
  if ((tweet.card && !media.length) || (media.length && !range)) text = text.replace(/\s*https:\/\/t\.co\/\w+$/, '')
  text = expandUrls(text, tweet.url_entities ?? tweet.legacy?.entities?.urls)
  return decodeEntities(text).trim()
}

// The post it answers (its id, and its author's @name when X says it), or null.
const replyTo = (tweet: XTweetResult) => {
  const id = tweet.reply_to_results?.rest_id ?? tweet.legacy?.in_reply_to_status_id_str
  if (!id) return null
  return { id, username: tweet.reply_to_user_results?.result?.core?.screen_name ?? tweet.legacy?.in_reply_to_screen_name ?? null }
}

const mapTweetBody = (tweet: XTweetResult) => {
  const author = mapUserRef(tweet.core?.user_results?.result)
  const counts = { ...tweet.legacy, ...tweet.counts }
  const created = tweet.details?.created_at_ms ?? (tweet.legacy?.created_at ? Date.parse(tweet.legacy.created_at) : undefined)
  const urls = tweet.url_entities ?? tweet.legacy?.entities?.urls
  return {
    id: tweet.rest_id,
    url: `${X_BASE_URL}/${author?.username ?? 'i/web'}/status/${tweet.rest_id}`,
    author,
    text: tweetText(tweet),
    created_at: isoDate(created),
    lang: tweet.legacy?.lang ?? null,
    likes: counts.favorite_count ?? 0,
    reposts: counts.retweet_count ?? 0,
    replies: counts.reply_count ?? 0,
    quotes: counts.quote_count ?? 0,
    bookmarks: counts.bookmark_count ?? 0,
    views: toNumber(tweet.views?.count),
    media: (tweet.media_entities2 ?? tweet.legacy?.extended_entities?.media ?? tweet.legacy?.entities?.media ?? []).map(mapMedia),
    link: mapCard(tweet.card, urls),
    article: articleSummary(tweet.article?.article_results?.result),
    reply_to: replyTo(tweet),
    is_sensitive: tweet.legacy?.possibly_sensitive ?? false,
  }
}

// A repost is shown as the post it shares, saying who reposted it (`reposted_by`).
export const mapTweet = (result: XTweetResult) => {
  const wrapper = unwrapTweet(result)!
  const original = unwrapTweet(wrapper.legacy?.retweeted_status_results?.result)
  const tweet = original ?? wrapper
  const quoted = unwrapTweet(tweet.quoted_tweet_results?.result)
  return {
    ...mapTweetBody(tweet),
    quoted: quoted ? mapTweetBody(quoted) : null,
    reposted_by: original ? (mapUserRef(wrapper.core?.user_results?.result)?.username ?? null) : null,
  }
}

export type XPost = ReturnType<typeof mapTweet>

type ItemContent = { tweet_results?: { result?: XTweetResult | null } }

// Ads come as tweets too (in replies, timelines…), marked with their promotion: left out.
const tweetOfItem = (content: unknown) => {
  const itemContent = (content as { itemContent?: ItemContent } | undefined)?.itemContent
  const promoted = itemContent as { promotedMetadata?: unknown; promoted_metadata?: unknown } | undefined
  if (promoted?.promotedMetadata || promoted?.promoted_metadata) return null
  const tweet = unwrapTweet(itemContent?.tweet_results?.result)
  return tweet ? mapTweet(tweet) : null
}

const instructionsOf = (timeline: XTimeline | null | undefined): XTimelineInstruction[] => timeline?.instructions ?? []

// Tweets of a timeline, in order, and the pinned one apart.
// What X mixes into a timeline that isn't of it: «Discover more» under a post's replies (other
// accounts' posts) and ads.
const NOT_OURS = /^(tweetdetailrelatedtweets|promoted-tweet|promotedtweet)/

export const timelineTweets = (timeline: XTimeline | null | undefined) => {
  let pinned: XPost | null = null
  const posts: XPost[] = []
  const add = (content: unknown) => {
    const post = tweetOfItem(content)
    if (post && !posts.some((known) => known.id === post.id)) posts.push(post)
  }
  for (const instruction of instructionsOf(timeline)) {
    if (instruction.__typename === 'TimelinePinEntry' && instruction.entry) pinned = tweetOfItem(instruction.entry.content)
    for (const entry of instruction.entries ?? []) {
      if (NOT_OURS.test(entry.entry_id ?? '')) continue
      const items = (entry.content as { items?: { item?: unknown }[] }).items
      // Modules (conversations, a media grid) hold several tweets.
      for (const content of items ? items.map((item) => item.item) : [entry.content]) add(content)
    }
    // Later pages of a module (the media grid) come as items to add to it.
    for (const item of instruction.module_items ?? instruction.moduleItems ?? []) add(item.item)
  }
  return { pinned, posts }
}

export const mapUserPosts = ({ username, sort, data }: { username: string; sort: string; data: XUserPostsData }) => {
  const { pinned, posts } = timelineTweets(data.user_result_by_screen_name?.result?.profile_user_originals_timeline?.timeline)
  return { username, sort, pinned, posts: posts.filter((post) => post.id !== pinned?.id) }
}

// A page of a profile's tab read with the account (account-profile.ts). The replies tab
// brings each reply with the posts above it: only the profile's own are kept (each says
// what it answers, `reply_to`). The pinned post comes first in the posts tab.
export const mapProfileTab = ({
  username,
  tab,
  cursor,
  data,
}: {
  username: string
  tab: string
  cursor: string | null
  data: XUserPostsData
}) => {
  const timeline = findTimeline(data.user_result_by_screen_name?.result)
  const { pinned, posts } = timelineTweets(timeline)
  const own = (post: { author: { username: string } | null }) => post.author?.username.toLowerCase() === username.toLowerCase()
  const shown = posts.filter((post) => post.id !== pinned?.id && (tab !== 'replies' || own(post)))
  return {
    username,
    tab,
    pinned: tab === 'posts' && !cursor ? pinned : null,
    posts: shown,
    next_cursor: posts.length ? bottomCursor(timeline) : null,
  }
}

// A page of a post's replies with the account (account-replies.ts): without the post itself
// and those it replies to, which come first in the first page.
export const mapPostReplies = ({ id, sort, data }: { id: string; sort: string; data: XTweetDetailData }) => {
  const conversation = data.threaded_conversation_with_injections_v2
  const posts = timelineTweets(conversation).posts
  const index = posts.findIndex((post) => post.id === id)
  const replies = index >= 0 ? posts.slice(index + 1) : posts.filter((post) => post.id !== id)
  return { id, sort, posts: replies, next_cursor: posts.length ? bottomCursor(conversation) : null }
}

// The post, the ones it replies to (`parents`) and the replies X shows logged out.
export const mapTweetPage = ({ tweet, detail }: { tweet: XTweetData; detail: XTweetDetailData | null }) => {
  const post = mapTweet(tweet.tweet_result_by_rest_id!.result!)
  const conversation = timelineTweets(detail?.threaded_conversation_with_injections_v2).posts
  const index = conversation.findIndex((item) => item.id === post.id)
  return {
    ...post,
    parents: index > 0 ? conversation.slice(0, index) : [],
    reply_list: index >= 0 ? conversation.slice(index + 1) : conversation.filter((item) => item.id !== post.id),
  }
}

const bannerOf = (community: XCommunityResult) =>
  community.custom_banner_media_results?.result?.media_info?.original_img_url ??
  community.default_banner_media_results?.result?.media_info?.original_img_url ??
  null

export const mapCommunity = (data: XCommunityData) => {
  const community = data.community_results_by_rest_id!.result!
  return {
    id: community.rest_id,
    name: community.name ?? '',
    url: `${X_BASE_URL}/i/communities/${community.rest_id}`,
    description: community.description ?? '',
    question: community.question ?? null,
    topic: community.primary_community_topic?.topic_name ?? null,
    members: community.member_count ?? null,
    created_at: isoDate(community.created_at),
    is_open: community.join_policy === 'Open',
    is_nsfw: community.is_nsfw ?? false,
    banner_url: bannerOf(community),
    creator: mapUserRef(community.creator_results?.result),
    member_sample: (community.members_facepile_results ?? []).map((member) => mapUserRef(member.result)).filter((user) => user != null),
    rules: (community.rules ?? []).map((rule) => ({ name: rule.name ?? '', description: rule.description ?? null })),
  }
}

// The timeline is a few levels down; found by its `instructions`.
export const findTimeline = (value: unknown, depth = 0): XTimeline | null => {
  if (!value || typeof value !== 'object' || depth > 8) return null
  if (Array.isArray((value as XTimeline).instructions)) return value as XTimeline
  for (const child of Object.values(value)) {
    const found = findTimeline(child, depth + 1)
    if (found) return found
  }
  return null
}

export const mapCommunityPosts = ({ id, data }: { id: string; data: XCommunityPostsData }) => ({
  id,
  posts: timelineTweets(findTimeline(data)).posts,
})

// Profiles for a search (X has no logged-out search: these are exact @names that exist).
export const mapSearchUsers = ({ query, users }: { query: string; users: XUserData[] }) => ({
  query,
  profiles: users.map(mapUser),
})

// Profiles in a timeline (the "people" tab of a search).
export const timelineUsers = (timeline: XTimeline | null | undefined) => {
  const users: ReturnType<typeof mapUserSummary>[] = []
  for (const instruction of instructionsOf(timeline)) {
    for (const entry of instruction.entries ?? []) {
      if (NOT_OURS.test(entry.entry_id ?? '')) continue
      const items = (entry.content as { items?: { item?: unknown }[] }).items
      for (const content of items ? items.map((item) => item.item) : [entry.content]) {
        const user = (content as { itemContent?: { user_results?: { result?: XUserResult | null } } } | undefined)?.itemContent
          ?.user_results?.result
        if (user && mapUserRef(user) && !users.some((known) => known.id === user.rest_id)) users.push(mapUserSummary(user))
      }
    }
  }
  return users
}

// A page of search results: posts, or people for the people search.
export const mapSearch = ({ query, type, data }: { query: string; type: string; data: unknown }) => {
  const timeline = findTimeline(data)
  const posts = timelineTweets(timeline).posts
  const users = timelineUsers(timeline)
  return {
    query,
    type,
    source: 'account' as const,
    posts,
    users,
    next_cursor: posts.length || users.length ? bottomCursor(timeline) : null,
  }
}

type TypeaheadItem = { __typename?: string; query?: string; user_results?: { result?: XUserResult | null } }

// The suggestions of x.com's search box: searches to make, and profiles.
export const mapSearchSuggestions = ({ query, data }: { query: string; data: unknown }) => {
  const items =
    (data as { viewer?: { search_search_by_raw_query?: { global_search_typeahead?: { items?: TypeaheadItem[] } } } }).viewer
      ?.search_search_by_raw_query?.global_search_typeahead?.items ?? []
  return {
    query,
    queries: [...new Set(items.flatMap((item) => (item.__typename === 'TypeaheadQuerySuggestionItem' && item.query ? [item.query] : [])))],
    users: items.flatMap((item) => {
      const user = item.user_results?.result
      return user && mapUserRef(user) ? [mapUserSummary(user)] : []
    }),
  }
}

// The cursor of a timeline's next page, if it has one.
export const bottomCursor = (timeline: XTimeline | null | undefined) => {
  for (const instruction of instructionsOf(timeline)) {
    for (const entry of [...(instruction.entries ?? []), ...(instruction.entry ? [instruction.entry] : [])]) {
      const content = entry.content as { cursor_type?: string; cursorType?: string; value?: string }
      if ((content.cursor_type ?? content.cursorType) === 'Bottom' && content.value) return content.value
    }
  }
  return null
}

export const mapUserHighlights = ({ username, data }: { username: string; data: XTimelineData }) => {
  const timeline = findTimeline(data)
  const posts = timelineTweets(timeline).posts
  // X keeps giving a cursor after the last page: only follow it while posts come.
  return { username, posts, next_cursor: posts.length ? bottomCursor(timeline) : null }
}

export const mapTrending = ({
  period,
  language,
  place = null,
  topic = null,
  category = null,
  data,
}: {
  period: string
  language: string
  place?: string | null
  topic?: string | null
  category?: string | null
  data: XTimelineData
}) => ({
  period,
  language,
  place,
  topic,
  category,
  ...pageOf(findTimeline(data)),
})

// A page of a timeline: its posts, and the cursor of the next one (only while it brings posts).
const pageOf = (timeline: XTimeline | null) => {
  const posts = timelineTweets(timeline).posts
  return { posts, next_cursor: posts.length ? bottomCursor(timeline) : null }
}

export const mapTrendingPlaces = (language: string) => ({ places: placeNames(language) })

// A community's latest posts with photos or videos.
export const mapCommunityMedia = ({ id, data }: { id: string; data: XTimelineData }) => ({
  id,
  posts: timelineTweets(findTimeline(data)).posts,
})

const ms = (value: string | number | null | undefined) => {
  const number = Number(value)
  return number > 0 ? new Date(number).toISOString() : null
}

// Logged out, X gives only the id and photo of who is in a Space (the host has a name).
const spaceUser = (user: {
  avatar_url?: string
  display_name?: string
  twitter_screen_name?: string
  is_verified?: boolean
  user_results?: { rest_id?: string; result?: XUserResult | null }
}) => {
  const ref = mapUserRef(user.user_results?.result)
  return {
    id: user.user_results?.rest_id ?? ref?.id ?? null,
    username: user.twitter_screen_name ?? ref?.username ?? null,
    name: user.display_name ?? ref?.name ?? null,
    avatar_url: user.avatar_url ?? ref?.avatar_url ?? null,
    is_verified: user.is_verified ?? ref?.is_verified ?? false,
  }
}

// A Space: live audio rooms. X gives who is in it, not the audio, to logged-out visitors.
export const mapSpace = (data: XSpaceData) => {
  const space = data.audio_space_by_rest_id!
  const meta = space.metadata!
  const participants = meta.participants ?? {}
  return {
    id: space.rest_id ?? null,
    url: `${X_BASE_URL}/i/spaces/${space.rest_id}`,
    title: meta.title ?? null,
    // Running, Ended, NotStarted…
    state: meta.state ?? null,
    host: mapUserRef(meta.creator_results?.result),
    started_at: ms(meta.start),
    scheduled_at: ms(meta.scheduled_start),
    ended_at: ms(meta.ended_at),
    live_listeners: meta.total_live_listeners ?? null,
    replay_listens: meta.total_replay_watched ?? null,
    has_replay: meta.is_space_available_for_replay ?? false,
    admins: (participants.admins ?? []).map(spaceUser),
    speakers: (participants.speakers ?? []).map(spaceUser),
    listeners: participants.total ?? null,
  }
}

// A live video: its details and an HLS playlist to watch it live or recorded.
export const mapBroadcast = ({ broadcast, stream }: { broadcast: XBroadcast; stream: XLiveStream | null }) => ({
  id: broadcast.id,
  url: `${X_BASE_URL}/i/broadcasts/${broadcast.id}`,
  title: broadcast.status || null,
  // RUNNING (live), ENDED, NOT_STARTED…
  state: broadcast.state ?? null,
  is_live: broadcast.state === 'RUNNING',
  host: broadcast.username
    ? {
        id: broadcast.twitter_user_id ?? null,
        username: broadcast.username,
        name: broadcast.user_display_name ?? broadcast.username,
        avatar_url: broadcast.profile_image_url ?? null,
      }
    : null,
  host_id: broadcast.twitter_user_id ?? null,
  post_id: broadcast.tweet_id ?? null,
  watching: toNumber(broadcast.total_watching),
  watched: toNumber(broadcast.total_watched),
  started_at: ms(broadcast.start_ms),
  scheduled_at: ms(broadcast.scheduled_start_ms),
  ended_at: ms(broadcast.end_ms),
  width: broadcast.width ?? null,
  height: broadcast.height ?? null,
  has_replay: broadcast.available_for_replay ?? false,
  cover_url: broadcast.image_url_medium ?? broadcast.image_url ?? broadcast.pre_live_slate_url ?? null,
  // The browser plays it (Safari, Chrome 142+ and Edge natively).
  stream_url: stream?.source?.noRedirectPlaybackUrl ?? stream?.source?.location ?? null,
})

// An article in plain blocks: paragraphs, headings, list items, quotes and images, each
// with its text split in spans (bold, links).
export const mapArticle = (data: XArticleData) => {
  const tweet = unwrapTweet(data.tweet_result_by_rest_id?.result)!
  const article = tweet.article!.article_results!.result!
  const images = new Map(
    (article.media_entities ?? []).map((media) => [
      media.media_id,
      {
        url: media.media_info?.original_img_url ?? null,
        width: media.media_info?.original_img_width ?? null,
        height: media.media_info?.original_img_height ?? null,
      },
    ]),
  )
  const entities = new Map((article.content_state?.entity_map ?? []).map((entity) => [Number(entity.key), entity.value]))

  const spans = (block: NonNullable<NonNullable<XArticle['content_state']>['blocks']>[number]) => {
    const text = block.text
    // Where links and bold start or end: the text is cut there.
    const cuts = new Set([0, text.length])
    for (const range of [...(block.entity_ranges ?? []), ...(block.inline_style_ranges ?? [])])
      cuts.add(range.offset).add(range.offset + range.length)
    const points = [...cuts].sort((a, b) => a - b)
    return points.slice(0, -1).flatMap((start, index) => {
      const end = points[index + 1]
      const inside = (range: { offset: number; length: number }) => range.offset <= start && range.offset + range.length >= end
      const link = (block.entity_ranges ?? [])
        .filter(inside)
        .map((range) => entities.get(range.key))
        .find((entity) => entity?.type === 'LINK')
      const bold = (block.inline_style_ranges ?? []).some((range) => inside(range) && range.style === 'Bold')
      const italic = (block.inline_style_ranges ?? []).some((range) => inside(range) && range.style === 'Italic')
      const part = text.slice(start, end)
      return part ? [{ text: part, url: link?.data.url ?? null, bold, italic }] : []
    })
  }

  const KINDS: Record<string, string> = {
    unstyled: 'paragraph',
    'header-one': 'heading',
    'header-two': 'heading',
    'header-three': 'subheading',
    'unordered-list-item': 'bullet',
    'ordered-list-item': 'number',
    blockquote: 'quote',
    'code-block': 'code',
  }

  type Span = ReturnType<typeof spans>[number]
  type Block = {
    // paragraph, heading, subheading, bullet, number, quote, code, image or post (an embedded one)
    kind: string
    spans: Span[]
    image?: { url: string | null; width: number | null; height: number | null }
    post_id?: string
  }

  const blocks = (article.content_state?.blocks ?? []).flatMap((block): Block[] => {
    if (block.type === 'atomic') {
      const entity = block.entity_ranges?.map((range) => entities.get(range.key)).find(Boolean)
      if (entity?.type === 'MEDIA') {
        return (entity.data.media_items ?? []).flatMap((item) => {
          const image = images.get(item.media_id)
          return image?.url ? [{ kind: 'image', image, spans: [] }] : []
        })
      }
      if (entity?.type === 'TWEET' && entity.data.tweetId) return [{ kind: 'post', post_id: entity.data.tweetId, spans: [] }]
      return []
    }
    if (!block.text.trim()) return []
    return [{ kind: KINDS[block.type] ?? 'paragraph', spans: spans(block) }]
  })

  const author = mapUserRef(tweet.core?.user_results?.result)
  return {
    id: article.rest_id ?? null,
    post_id: tweet.rest_id,
    url: `${X_BASE_URL}/${author?.username ?? 'i'}/article/${tweet.rest_id}`,
    title: article.title ?? null,
    author,
    cover_url: article.cover_media_results?.result?.media_info?.original_img_url ?? null,
    published_at: article.metadata?.first_published_at_secs
      ? new Date(article.metadata.first_published_at_secs * 1000).toISOString()
      : null,
    likes: tweet.counts?.favorite_count ?? null,
    replies: tweet.counts?.reply_count ?? null,
    views: toNumber(tweet.views?.count),
    blocks,
  }
}

// ---------------------------------------------------------------- sports

const nflTeam = (
  team:
    | {
        rest_id?: string
        team_information?: {
          abbreviation?: string
          team_name?: string
          short_name?: string
          location?: string
          flag?: string
          light_mode_flag?: string
        }
      }
    | undefined,
) => ({
  id: team?.rest_id ?? null,
  abbreviation: team?.team_information?.abbreviation ?? null,
  name: team?.team_information?.team_name ?? null,
  logo_url: team?.team_information?.light_mode_flag ?? team?.team_information?.flag ?? null,
})

// Game status in the same words for every league.
const gameStatus = (status: string | undefined) => {
  const value = (status ?? '').toLowerCase()
  if (['completed', 'closed', 'complete', 'final'].includes(value)) return 'final'
  if (['scheduled', 'created'].includes(value)) return 'scheduled'
  if (!value) return null
  return 'live'
}

export const mapNbaGames = ({ data, teams }: { data: XNbaScheduleData; teams: XNbaTeamsData | null }) => {
  const logos = new Map((teams?.nba_teams_v2?.teams ?? []).map((team) => [team.rest_id, team.info?.logo?.url ?? null]))
  return {
    league: 'NBA',
    games: (data.nba_schedule?.games ?? []).map((game) => {
      const summary = game.summary ?? {}
      const side = (team: typeof summary.home, points: number | undefined) => ({
        id: team?.team?.rest_id ?? null,
        abbreviation: team?.abbreviation ?? null,
        name: team?.name ?? null,
        logo_url: logos.get(team?.team?.rest_id) ?? null,
        points: points ?? team?.points ?? null,
        record: team?.record_wins != null ? `${team.record_wins}-${team.record_losses ?? 0}` : null,
      })
      return {
        id: game.rest_id,
        starts_at: ms(summary.scheduled_ms),
        status: gameStatus(game.live?.status ?? summary.status),
        home: side(summary.home, game.live?.home_points),
        away: side(summary.away, game.live?.away_points),
      }
    }),
  }
}

export const mapNflGames = (data: XNflScheduleData) => ({
  league: 'NFL',
  games: (data.nfl_schedule?.games ?? []).map((game) => {
    const teams = game.basic_data?.teams ?? []
    const scores = game.score?.team_score_summaries
    const side = (score: { points?: number; team?: { rest_id?: string } } | undefined, fallback: number) => {
      const team = teams.find((item) => item.rest_id === score?.team?.rest_id) ?? teams[fallback]
      return { ...nflTeam(team), points: score?.points ?? null, record: null }
    }
    const start = game.basic_data?.start_time ? Date.parse(game.basic_data.start_time.replace(' +0000', 'Z').replace(' ', 'T')) : NaN
    return {
      id: game.rest_id,
      starts_at: Number.isNaN(start) ? null : new Date(start).toISOString(),
      status: gameStatus(game.score?.status),
      week: game.basic_data?.season_week ?? null,
      home: side(scores?.home_team, 0),
      away: side(scores?.away_team, 1),
    }
  }),
})

export const mapNflStandings = (data: XNflStandingsData) => ({
  league: 'NFL',
  teams: (data.nfl_standings ?? []).map((row) => ({
    ...nflTeam(row.team_id),
    // e.g. "Nfcwest" → "NFC West"
    division: row.division_alias
      ? row.division_alias.replace(
          /^(afc|nfc)(\w+)$/i,
          (_, conference: string, name: string) => `${conference.toUpperCase()} ${name[0].toUpperCase()}${name.slice(1)}`,
        )
      : null,
    division_rank: row.rank?.division ?? null,
    conference_rank: row.rank?.conference ?? null,
    clinched: row.rank?.clinched ?? null,
    wins: row.wins ?? 0,
    losses: row.losses ?? 0,
    ties: row.ties ?? 0,
    win_pct: row.win_pct ?? null,
    points_for: row.points_for ?? null,
    points_against: row.points_against ?? null,
  })),
})

// The topics trending now (account-trends.ts), in X's order, and its categories by name.
export const mapTrends = (data: { topics: string[]; categories: { id: string; name: string }[] }) => ({
  topics: [...new Set(data.topics)],
  categories: TRENDING_CATEGORIES.map((category) => ({
    id: category.id,
    name: category.name,
    known: data.categories.some((live) => live.id === category.id),
  })),
})

export const mapTrendingCategories = () => ({ categories: TRENDING_CATEGORIES.map(({ id, name }) => ({ id, name })) })

// A page of the account's home (account-home.ts), without its ads (promoted-tweet entries).
export const mapHome = ({ feed, data }: { feed: string; data: unknown }) => {
  const timeline = findTimeline(data)
  const organic: XTimeline | null = timeline && {
    ...timeline,
    instructions: (timeline.instructions ?? []).map((instruction) => ({
      ...instruction,
      entries: instruction.entries?.filter((entry) => !entry.entry_id?.startsWith('promoted-')),
    })),
  }
  const { posts } = timelineTweets(organic)
  return { feed, posts, next_cursor: posts.length ? bottomCursor(timeline) : null }
}

// A subtitle track of a video's HLS playlist (subtitles.ts).
export type SubtitleTrack = { language: string; name: string; auto: boolean; uri: string }

// What the API says of them: the languages (the files are asked for one by one).
export const mapSubtitleTracks = ({ id, media, tracks }: { id: string; media: number; tracks: SubtitleTrack[] }) => ({
  id,
  media,
  subtitles: tracks.map(({ language, name, auto }) => ({ language, name, auto })),
})
