// What TikTok answers without its web's signatures (X-Bogus, X-Gnarly, msToken, which are
// not reproduced, and no browser makes them for the app): the HTML pages of profiles and
// videos, and the JSON endpoints that do without them (a profile's videos, comments,
// explore, lives and, with the account, search).

import { rawData } from '@social-apis/core/server'
import { getJson, media, page } from './client'
import { TIKTOK_URL, WEBCAST_URL } from './consts'
import type {
  TikTokCategory,
  TikTokCommentList,
  TikTokItemList,
  TikTokPlaylistDetail,
  TikTokPlaylists,
  TikTokStoryList,
  TikTokLiveFeed,
  TikTokSearchAnswer,
  TikTokUserDetail,
  TikTokVideoDetail,
} from './types'

export const USERNAME_PATTERN = /^[A-Za-z0-9_.]{1,40}$/
export const VIDEO_ID_PATTERN = /^\d{8,25}$/

const scopeEntry = <T extends { statusCode?: number }>(scope: Record<string, unknown> | null, key: string) => {
  const entry = scope?.[key] === undefined ? undefined : rawData<T>(scope[key])
  // statusCode 10221/10202/…: the user or video does not exist (or is not public).
  return entry && !entry.statusCode ? entry : null
}

export const fetchUser = async ({ username }: { username: string }) =>
  scopeEntry<TikTokUserDetail>(await page(`/@${encodeURIComponent(username)}`), 'webapp.user-detail')

// Any author works in the URL: TikTok finds the video by its id.
export const fetchVideo = async ({ id, fresh = false }: { id: string; fresh?: boolean }) =>
  scopeEntry<TikTokVideoDetail>(await page(`/@/video/${id}`, { fresh }), 'webapp.video-detail')

// The video file, or null when the video does not exist or has none (photo posts). Its URL
// only works with the cookies of a recent visit to the video: when TikTok refuses it, the
// page is loaded again for a new URL and cookies.
export const fetchVideoMedia = async ({ id, range }: { id: string; range: string | null }) => {
  for (const fresh of [false, true]) {
    const video = (await fetchVideo({ id, fresh }))?.itemInfo?.itemStruct?.video
    const url = video?.playAddr || video?.downloadAddr
    if (!url) return null
    const response = await media(url, range)
    if (response.ok || fresh) return response
    await response.body?.cancel()
  }
  return null
}

// A video's subtitles in one language (WebVTT), or null when it has none in it. Like the video,
// their URL comes from a visit to the video: when it no longer works, the page is loaded again.
export const fetchSubtitles = async ({ id, language }: { id: string; language: string }) => {
  for (const fresh of [false, true]) {
    const subtitles = (await fetchVideo({ id, fresh }))?.itemInfo?.itemStruct?.video?.subtitleInfos ?? []
    const url = subtitles.find((subtitle) => subtitle.LanguageCodeName === language && subtitle.Url)?.Url
    if (!url) return null
    const response = await media(url, null)
    if (response.ok) return response.text()
    await response.body?.cancel()
  }
  return null
}

export const fetchCategories = () => getJson<{ categoryList?: TikTokCategory[] }>(TIKTOK_URL, '/api/explore/category_list/', {})

export const fetchExplore = ({ category }: { category: number }) =>
  getJson<TikTokItemList & { statusCode?: number }>(
    TIKTOK_URL,
    '/api/explore/item_list/',
    { categoryType: category, count: 16 },
    { fresh: true },
  )

// Lives in progress, as TikTok suggests them to a visitor.
export const fetchLive = () =>
  getJson<TikTokLiveFeed>(WEBCAST_URL, '/webcast/feed/', {
    channel_id: 86,
    content_type: 0,
    count: 20,
    max_time: 0,
    device_type: 'web_h264',
    req_from: 'pc_web_suggested_host',
    webcast_language: 'es',
    user_is_login: 'false',
  })

// The id the profile lists ask for (its secUid), from its page; null if it doesn't exist.
const secUidOf = async (username: string) => (await fetchUser({ username }))?.userInfo?.user?.secUid ?? null

// A profile's videos, newest first, from its creator list (the post list wants signatures).
// `cursor`: the time (ms) its last video was posted; the page brings older ones.
export const fetchUserVideos = async ({ username, cursor }: { username: string; cursor?: string }) => {
  const secUid = await secUidOf(username)
  if (!secUid) return null
  return getJson<TikTokItemList & { hasMorePrevious?: boolean }>(TIKTOK_URL, '/api/creator/item_list/', {
    secUid,
    count: 15,
    type: 1,
    // Not cached without a cursor: "now" changes every time.
    cursor: cursor ?? Math.floor(Date.now() / 60_000) * 60_000,
  })
}

// The videos a profile reposted, 30 a page (no signatures needed, unlike its own videos').
export const fetchUserReposts = async ({ username, cursor }: { username: string; cursor?: string }) => {
  const secUid = await secUidOf(username)
  if (!secUid) return null
  return getJson<TikTokItemList>(TIKTOK_URL, '/api/repost/item_list/', { secUid, count: 30, cursor: cursor ?? 0 })
}

// Most pages of stories asked in one go (TikTok gives at most 4 a page).
const MAX_STORY_PAGES = 10

// A profile's stories (they last a day), by its numeric id, oldest first. No signatures
// needed. All of them, page after page (from `cursor`, if given).
export const fetchUserStories = async ({ username, cursor }: { username: string; cursor?: string }) => {
  const id = (await fetchUser({ username }))?.userInfo?.user?.id
  if (!id) return null
  const items: NonNullable<TikTokStoryList['itemList']> = []
  let next: string | number = cursor ?? 0
  for (let page = 0; page < MAX_STORY_PAGES; page++) {
    const data = await getJson<TikTokStoryList>(TIKTOK_URL, '/api/story/item_list/', {
      authorId: id,
      count: 10,
      cursor: next,
      loadBackward: 'false',
    })
    const found = data.itemList ?? []
    items.push(...found.filter((item) => !items.some((known) => known.id === item.id)))
    if (!data.HasMoreAfter || !data.MaxCursor || !found.length || data.MaxCursor === String(next)) {
      return { itemList: items, HasMoreAfter: false } satisfies TikTokStoryList
    }
    next = data.MaxCursor
  }
  return { itemList: items, HasMoreAfter: true, MaxCursor: String(next) } satisfies TikTokStoryList
}

// A profile's playlists («mixes»): their names, covers and how many videos each has.
export const fetchUserPlaylists = async ({ username, cursor }: { username: string; cursor?: string }) => {
  const secUid = await secUidOf(username)
  if (!secUid) return null
  return getJson<TikTokPlaylists>(TIKTOK_URL, '/api/user/playlist/', { secUid, count: 20, cursor: cursor ?? 0 })
}

export const PLAYLIST_ID_PATTERN = /^\d{8,25}$/

// A playlist: what it is and its videos, 30 a page. Null when TikTok knows no such playlist.
export const fetchPlaylist = async ({ id, cursor }: { id: string; cursor?: string }) => {
  const [detail, items] = await Promise.all([
    getJson<TikTokPlaylistDetail>(TIKTOK_URL, '/api/mix/detail/', { mixId: id }),
    getJson<TikTokItemList>(TIKTOK_URL, '/api/mix/item_list/', { mixId: id, count: 30, cursor: cursor ?? 0 }),
  ])
  return detail?.mixInfo?.id || items?.itemList?.length ? { detail, items } : null
}

// A video's comments, 20 a page. Only with the app id: with the web's other parameters
// TikTok wants their signatures.
export const fetchComments = ({ id, cursor }: { id: string; cursor?: string }) =>
  getJson<TikTokCommentList>(TIKTOK_URL, '/api/comment/list/', { aweme_id: id, count: 20, cursor: cursor ?? 0 }, { bare: true })

// The replies to a comment, 20 a page (the same bare request as the comments).
export const fetchCommentReplies = ({ id, comment, cursor }: { id: string; comment: string; cursor?: string }) =>
  getJson<TikTokCommentList>(
    TIKTOK_URL,
    '/api/comment/list/reply/',
    { item_id: id, comment_id: comment, count: 20, cursor: cursor ?? 0 },
    { bare: true },
  )

export const SEARCH_TYPES = ['top', 'videos', 'users'] as const
export type SearchType = (typeof SEARCH_TYPES)[number]

const SEARCH_PATH: Record<SearchType, string> = {
  top: '/api/search/general/full/',
  videos: '/api/search/item/full/',
  users: '/api/search/user/full/',
}

// Search, with the account (without a session TikTok's web shows «Something went wrong»).
// `cursor`: the offset of the next page.
export const searchWithAccount = ({ query, type, cursor }: { query: string; type: SearchType; cursor?: string }) =>
  getJson<TikTokSearchAnswer>(
    TIKTOK_URL,
    SEARCH_PATH[type],
    { keyword: query, [type === 'users' ? 'cursor' : 'offset']: cursor ?? 0 },
    { bare: true, who: 'account' },
  )
