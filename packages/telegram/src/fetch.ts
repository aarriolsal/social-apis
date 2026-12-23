// One function per thing Telegram shows logged out. Each returns the page as Telegram sent
// it (mapped by ./map), or null when there is nothing there.

import { page } from './client'
import type { TelegramPage } from './types'

const enc = encodeURIComponent

// t.me answers unknown names with a generic card, without a title.
const hasTitle = (found: TelegramPage) => /class="tgme_page_title"/.test(found.html)

// A channel's web preview (t.me/s/<name>); Telegram sends anything else (groups, people,
// bots, channels without preview) to its card instead.
const isPreview = (found: TelegramPage) => new URL(found.url).pathname.startsWith('/s/') && /class="tgme_channel_info"/.test(found.html)

// The card of any public @name: channel, group, person or bot (t.me/<name>).
export const fetchUser = async ({ username }: { username: string }) => {
  const found = await page(`/${enc(username)}`)
  return hasTitle(found) ? found : null
}

// The card plus, for channels with a web preview, that preview (its photo, video and link
// counts are only there).
export const fetchProfile = async ({ username }: { username: string }) => {
  const card = await fetchUser({ username })
  if (!card) return null
  const preview = /Preview channel|subscribers?</.test(card.html) ? await fetchChannelPosts({ username }).catch(() => null) : null
  return { card, preview }
}

// About 20 posts of a channel: the latest, those `before` a post id (older) or `after` one
// (newer), or those around post `around`.
export const fetchChannelPosts = async ({
  username,
  before,
  after,
  around,
}: {
  username: string
  before?: number | null
  after?: number | null
  around?: number | null
}) => {
  const query = before ? `?before=${before}` : after ? `?after=${after}` : ''
  const found = await page(`/s/${enc(username)}${around ? `/${around}` : ''}${query}`)
  return isPreview(found) ? found : null
}

// A channel's posts that contain `query` (its own search; older ones `before` a post id).
export const fetchChannelSearch = async ({ username, query, before }: { username: string; query: string; before?: number | null }) => {
  const found = await page(`/s/${enc(username)}?q=${enc(query)}${before ? `&before=${before}` : ''}`)
  return isPreview(found) ? found : null
}

// One post, as its embeddable widget shows it (t.me/<name>/<id>?embed=1).
export const fetchPost = async ({ username, id }: { username: string; id: number }) => {
  const found = await page(`/${enc(username)}/${id}?embed=1&mode=tme`)
  return /data-post="/.test(found.html) ? found : null
}

// The comments of a post, from its discussion widget: only channels with a linked
// discussion group have them. Up to `limit`, the latest.
export const fetchComments = async ({ username, id, limit }: { username: string; id: number; limit: number }) => {
  const found = await page(`/${enc(username)}/${id}?embed=1&discussion=1&comments_limit=${limit}`)
  return /class="tgme_post_discussion/.test(found.html) ? found : null
}
