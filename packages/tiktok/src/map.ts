// From TikTok's answers to the JSON of the /api/tiktok endpoints.

import { TIKTOK_URL } from './consts'
import type {
  TikTokAuthor,
  TikTokCategory,
  TikTokComment,
  TikTokCommentList,
  TikTokItem,
  TikTokItemList,
  TikTokPlaylist,
  TikTokPlaylistDetail,
  TikTokPlaylists,
  TikTokStoryList,
  TikTokLiveFeed,
  TikTokSearchAnswer,
  TikTokSearchUser,
  TikTokUserDetail,
  TikTokVideoDetail,
} from './types'

const count = (value: number | string | null | undefined): number | null => {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

const isoFromSeconds = (value: number | string | null | undefined) => {
  const seconds = count(value)
  return seconds ? new Date(seconds * 1000).toISOString() : null
}

const firstUrl = (list: { url_list?: string[] } | undefined) => list?.url_list?.[0] ?? null

export const videoUrl = (username: string | null | undefined, id: string) => `${TIKTOK_URL}/@${username ?? ''}/video/${id}`

export const mapAuthor = (author: TikTokAuthor | undefined) =>
  author?.uniqueId
    ? {
        id: author.id ?? null,
        username: author.uniqueId,
        name: author.nickname ?? author.uniqueId,
        avatar_url: author.avatarMedium ?? author.avatarThumb ?? author.avatarLarger ?? null,
        is_verified: Boolean(author.verified),
      }
    : null

const hashtags = (item: TikTokItem) => {
  const tags = [
    ...(item.challenges ?? []).map((challenge) => challenge.title),
    ...(item.textExtra ?? []).map((extra) => extra.hashtagName),
  ].filter((tag): tag is string => Boolean(tag))
  return [...new Set(tags)]
}

export const mapVideo = (item: TikTokItem) => {
  const id = String(item.id ?? '')
  const author = mapAuthor(item.author)
  const images = (item.imagePost?.images ?? []).map((image) => image.imageURL?.urlList?.[0]).filter((url): url is string => Boolean(url))
  return {
    id,
    url: videoUrl(author?.username, id),
    kind: images.length ? ('photos' as const) : ('video' as const),
    description: item.desc ?? '',
    created_at: isoFromSeconds(item.createTime),
    author,
    stats: {
      plays: count(item.stats?.playCount ?? item.statsV2?.playCount),
      likes: count(item.stats?.diggCount ?? item.statsV2?.diggCount),
      comments: count(item.stats?.commentCount ?? item.statsV2?.commentCount),
      shares: count(item.stats?.shareCount ?? item.statsV2?.shareCount),
      saves: count(item.stats?.collectCount ?? item.statsV2?.collectCount),
    },
    duration: item.video?.duration || null,
    width: item.video?.width || null,
    height: item.video?.height || null,
    cover_url: item.video?.cover || item.video?.originCover || images[0] || null,
    images,
    music: item.music?.id
      ? {
          id: item.music.id,
          title: item.music.title ?? '',
          author: item.music.authorName ?? null,
          is_original: Boolean(item.music.original),
          cover_url: item.music.coverThumb ?? null,
        }
      : null,
    hashtags: hashtags(item),
    subtitles: (item.video?.subtitleInfos ?? [])
      .filter((subtitle) => subtitle.Url && subtitle.LanguageCodeName)
      .map((subtitle) => ({ language: subtitle.LanguageCodeName!, format: subtitle.Format ?? null, url: subtitle.Url! })),
    is_ad: Boolean(item.isAd),
    is_pinned: Boolean(item.isPinnedItem),
    ai_generated: Boolean(item.AIGCDescription),
    location: item.locationCreated ?? null,
  }
}

export type TikTokVideo = ReturnType<typeof mapVideo>

const mapItems = (items: TikTokItem[] | undefined) => (items ?? []).filter((item) => item.id).map(mapVideo)

export const mapUser = (detail: TikTokUserDetail) => {
  const user = detail.userInfo?.user
  const stats = detail.userInfo?.stats
  if (!user?.uniqueId) return null
  return {
    id: user.id ?? null,
    sec_uid: user.secUid ?? null,
    username: user.uniqueId,
    name: user.nickname ?? user.uniqueId,
    bio: user.signature ?? '',
    avatar_url: user.avatarLarger ?? user.avatarMedium ?? user.avatarThumb ?? null,
    is_verified: Boolean(user.verified),
    is_private: Boolean(user.privateAccount),
    is_organization: Boolean(user.isOrganization),
    category: user.commerceUserInfo?.category || null,
    website: user.bioLink?.link || null,
    created_at: isoFromSeconds(user.createTime),
    // A live in progress (its room id), else null.
    live_room_id: user.roomId || null,
    // Its stories: /users/:username/stories.
    has_stories: user.UserStoryStatus === 1,
    followers: count(stats?.followerCount),
    following: count(stats?.followingCount),
    likes: count(stats?.heartCount ?? stats?.heart),
    videos: count(stats?.videoCount),
    url: `${TIKTOK_URL}/@${user.uniqueId}`,
  }
}

export const mapVideoPage = (detail: TikTokVideoDetail) => {
  const item = detail.itemInfo?.itemStruct
  return item?.id ? mapVideo(item) : null
}

// Explore's categories, with their names in Spanish when known.
const CATEGORY_NAMES: Record<number, string> = {
  120: 'Todo',
  101: 'Programas',
  104: 'Humor',
  100: 'Anime y cómics',
  103: 'Videojuegos',
  105: 'Día a día',
  112: 'Deportes',
  116: 'Educación',
  111: 'Comida',
  114: 'Sociedad',
  107: 'Relaciones',
  102: 'Belleza',
  113: 'Animales',
  115: 'Coches',
  106: 'Familia',
  109: 'Moda',
  118: 'Tecnología',
  108: 'Drama',
  117: 'Fitness y salud',
  119: 'Canto y baile',
  110: 'Playback',
}

export const mapCategories = (data: { categoryList?: TikTokCategory[] }) => ({
  categories: (data.categoryList ?? [])
    .filter((category) => category.type != null)
    .map((category) => ({ id: category.type!, name: CATEGORY_NAMES[category.type!] ?? category.name ?? String(category.type) })),
})

const hasMore = (data: { hasMore?: boolean; has_more?: boolean | number }) => Boolean(data.hasMore ?? data.has_more)

export const mapExplore = ({ category, data }: { category: number; data: TikTokItemList }) => ({
  category,
  videos: mapItems(data.itemList),
  has_more: hasMore(data),
})

export const mapLive = (data: TikTokLiveFeed) => ({
  rooms: (data.data ?? [])
    .map((entry) => entry.data)
    .filter((room) => room?.id_str && room.owner?.display_id)
    .map((room) => ({
      id: room!.id_str!,
      title: room!.title ?? '',
      viewers: count(room!.user_count),
      total_viewers: count(room!.stats?.total_user),
      likes: count(room!.like_count),
      cover_url: firstUrl(room!.cover),
      hashtag: room!.hashtag?.title || null,
      host: {
        username: room!.owner!.display_id!,
        name: room!.owner!.nickname ?? room!.owner!.display_id!,
        avatar_url: firstUrl(room!.owner!.avatar_thumb),
        bio: room!.owner!.bio_description ?? '',
        followers: count(room!.owner!.follow_info?.follower_count),
      },
      url: `${TIKTOK_URL}/@${room!.owner!.display_id}/live`,
    })),
})

// ---- Logged-in endpoints (read from the account's Chrome, see ./account) ----

// Several captured pages of the same list, without repeats.
const uniqueVideos = (pages: TikTokItem[][]) => {
  const seen = new Set<string>()
  return pages
    .flat()
    .filter((item) => item.id && !seen.has(String(item.id)) && seen.add(String(item.id)))
    .map(mapVideo)
}

// The next page of a profile: before the time of its last video.
export const mapUserVideos = ({ username, data }: { username: string; data: TikTokItemList & { hasMorePrevious?: boolean } }) => {
  const items = data.itemList ?? []
  const last = Number(items.at(-1)?.createTime)
  return {
    username,
    videos: mapItems(items),
    next_cursor: data.hasMorePrevious && last ? String(last * 1000) : null,
  }
}

// A list with TikTok's own cursor (reposts, playlists, a playlist's videos).
const nextOf = (data: { hasMore?: boolean; cursor?: string | number }) => (data.hasMore && data.cursor ? String(data.cursor) : null)

export const mapUserReposts = ({ username, data }: { username: string; data: TikTokItemList }) => ({
  username,
  videos: mapItems(data.itemList),
  next_cursor: nextOf(data),
})

export const mapUserStories = ({ username, data }: { username: string; data: TikTokStoryList }) => ({
  username,
  stories: mapItems(data.itemList),
  next_cursor: data.HasMoreAfter && data.MaxCursor ? data.MaxCursor : null,
})

const mapPlaylist = (playlist: TikTokPlaylist) => ({
  id: playlist.mixId ?? playlist.id ?? '',
  name: playlist.mixName ?? playlist.name ?? '',
  cover_url: playlist.cover ?? null,
  video_count: count(playlist.videoCount),
})

export const mapUserPlaylists = ({ username, data }: { username: string; data: TikTokPlaylists }) => ({
  username,
  playlists: (data.playList ?? []).map(mapPlaylist).filter((playlist) => playlist.id),
  next_cursor: nextOf(data),
})

export const mapPlaylistPage = ({
  id,
  data,
}: {
  id: string
  data: { detail: TikTokPlaylistDetail | null; items: TikTokItemList | null }
}) => {
  const info = data.detail?.mixInfo
  const videos = mapItems(data.items?.itemList)
  return {
    ...(info ? mapPlaylist(info) : { id, name: '', cover_url: null, video_count: null }),
    id,
    author: videos[0]?.author ?? null,
    videos,
    next_cursor: data.items ? nextOf(data.items) : null,
  }
}

const mapComment = (comment: TikTokComment) => ({
  id: comment.cid ?? '',
  text: comment.text ?? '',
  created_at: isoFromSeconds(comment.create_time),
  likes: count(comment.digg_count),
  replies: count(comment.reply_comment_total),
  liked_by_author: Boolean(comment.is_author_digged),
  author: comment.user?.unique_id
    ? {
        username: comment.user.unique_id,
        name: comment.user.nickname ?? comment.user.unique_id,
        avatar_url: firstUrl(comment.user.avatar_thumb),
      }
    : null,
})

// A comment's replies, 20 a page, oldest first. Each says the reply it answers (`reply_to`,
// with its author when it's in the same page), or none when it answers the comment.
export const mapCommentReplies = ({ id, comment, data }: { id: string; comment: string; data: TikTokCommentList }) => {
  const found = (data.comments ?? []).filter((reply) => reply.cid)
  const authorOf = new Map(found.map((reply) => [reply.cid, reply.user?.unique_id ?? null]))
  return {
    id,
    comment,
    total: count(data.total),
    comments: found.map((reply) => {
      const answers = reply.reply_to_reply_id && reply.reply_to_reply_id !== '0' ? reply.reply_to_reply_id : null
      return { ...mapComment(reply), reply_to: answers ? { id: answers, username: authorOf.get(answers) ?? null } : null }
    }),
    next_cursor: data.has_more && data.cursor ? String(data.cursor) : null,
  }
}

export const mapComments = ({ id, data }: { id: string; data: TikTokCommentList }) => ({
  id,
  total: count(data.total),
  comments: (data.comments ?? []).filter((comment) => comment.cid).map(mapComment),
  next_cursor: data.has_more && data.cursor ? String(data.cursor) : null,
})

const mapSearchUser = (entry: TikTokSearchUser) => {
  const user = entry.user_info
  if (!user?.unique_id) return null
  return {
    username: user.unique_id,
    name: user.nickname ?? user.unique_id,
    bio: user.signature ?? '',
    avatar_url: firstUrl(user.avatar_thumb),
    is_verified: Boolean(user.custom_verify),
    followers: count(user.follower_count),
  }
}

export const mapSearch = ({ query, type, data }: { query: string; type: string; data: TikTokSearchAnswer }) => {
  const items = [
    ...(data.item_list ?? []),
    ...(data.data ?? []).map((entry) => entry.item).filter((item): item is TikTokItem => Boolean(item)),
  ]
  const users = [...(data.user_list ?? []), ...(data.data ?? []).flatMap((entry) => entry.user_list ?? [])]
    .map(mapSearchUser)
    .filter((user): user is NonNullable<typeof user> => Boolean(user))
  const seen = new Set<string>()
  return {
    query,
    type,
    videos: uniqueVideos([items]),
    users: users.filter((user) => !seen.has(user.username) && seen.add(user.username)),
    next_cursor: data.has_more && data.cursor ? String(data.cursor) : null,
  }
}
