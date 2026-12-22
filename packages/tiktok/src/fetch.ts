// Logged-out data: the HTML pages of profiles and videos, and the JSON endpoints that
// answer without the web's signatures (explore and lives).

import { getJson, media, page } from './client'
import { TIKTOK_URL, WEBCAST_URL } from './consts'
import type { TikTokCategory, TikTokItemList, TikTokLiveFeed, TikTokUserDetail, TikTokVideoDetail } from './types'

export const USERNAME_PATTERN = /^[A-Za-z0-9_.]{1,40}$/
export const VIDEO_ID_PATTERN = /^\d{8,25}$/

const scopeEntry = <T extends { statusCode?: number }>(scope: Record<string, unknown> | null, key: string) => {
  const entry = scope?.[key] as T | undefined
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
