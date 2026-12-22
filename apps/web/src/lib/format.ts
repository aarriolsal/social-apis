const compact = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat('es')
const relative = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' })

export const formatCount = (value: number) => compact.format(value)
export const formatFullCount = (value: number) => full.format(value)
export const formatDate = (iso: string) => dateFormat.format(new Date(iso))

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
]

export const formatRelative = (iso: string) => {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit)
  }
  return 'ahora'
}

// Turns what the user typed into the page that shows it:
// @user, #tag, a threads.com post or profile URL, or a plain search.
export const resolveThreadsInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null

  const postUrl = value.match(/threads\.(?:com|net)\/@[\w.]+\/post\/([\w-]+)/)
  if (postUrl) return `/threads/post/${postUrl[1]}`

  const tagUrl = value.match(/threads\.(?:com|net)\/tag\/([^/?#\s]+)/)
  if (tagUrl) return `/threads/tag/${tagUrl[1]}`

  const profileUrl = value.match(/threads\.(?:com|net)\/@([\w.]+)/)
  if (profileUrl) return `/threads/@${profileUrl[1]}`

  if (/^@[\w.]+$/.test(value)) return `/threads/${value}`
  if (/^#\S+$/.test(value)) return `/threads/tag/${encodeURIComponent(value.slice(1))}`
  return `/threads/search?q=${encodeURIComponent(value)}`
}

// Keyword as Instagram writes it in /popular/<keyword>/ URLs.
export const popularSlug = (keyword: string) =>
  keyword.trim().replace(/^#/, '').toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-')

const INSTAGRAM_RESERVED = new Set(['p', 'reel', 'reels', 'tv', 'popular', 'explore', 'accounts', 'stories', 'direct'])

// Page of this app for an Instagram link, a post code, @username, #tag or text,
// or null for links that are not Instagram's.
export const resolveInstagramLink = (input: string): string | null => {
  const url = input.trim().match(/instagram\.com\/([^?#\s]*)/)
  if (!url) return null

  const [first, second, third] = url[1].split('/').filter(Boolean)
  if (!first) return null
  // /p/<code>/, /reel/<code>/ and /<user>/p/<code>/
  if (['p', 'reel', 'reels', 'tv'].includes(first) && second) return `/instagram/p/${second}`
  if (second && ['p', 'reel'].includes(second) && third) return `/instagram/p/${third}`
  if (first === 'explore' && second === 'locations' && third && /^\d+$/.test(third)) return `/instagram/locations/${third}`
  if (first === 'popular' && second) return `/instagram/popular/${encodeURIComponent(second)}`
  if (first === 'explore' && second === 'tags' && third) return `/instagram/popular/${encodeURIComponent(popularSlug(third))}`
  if (!INSTAGRAM_RESERVED.has(first)) return `/instagram/@${first}`
  return null
}

export const resolveInstagramInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null

  const link = resolveInstagramLink(value)
  if (link) return link
  if (/^@[\w.]+$/.test(value)) return `/instagram/${value}`
  // Without login there is no search: text opens its /popular/ page.
  return `/instagram/popular/${encodeURIComponent(popularSlug(value))}`
}

// Paths of x.com that are not profiles.
const X_RESERVED = new Set(['i', 'home', 'explore', 'search', 'hashtag', 'settings', 'messages', 'notifications', 'login', 'signup', 'tos', 'privacy', 'intent', 'share', 'compose'])
const X_USERNAME = /^[A-Za-z0-9_]{1,15}$/

// Page of this app for an x.com or twitter.com link, or null.
export const resolveXLink = (input: string): string | null => {
  const url = input.trim().match(/(?:^|\/\/|\.)(?:x|twitter)\.com\/([^?#\s]*)/)
  if (!url) return null
  const [first, second, third, fourth] = url[1].split('/').filter(Boolean)
  if (!first) return null
  if (first === 'i' && second === 'communities' && third && /^\d+$/.test(third)) return `/x/communities/${third}`
  if (first === 'i' && second === 'broadcasts' && third && /^[A-Za-z0-9]{8,20}$/.test(third)) return `/x/broadcasts/${third}`
  if (first === 'i' && second === 'spaces' && third && /^[A-Za-z0-9]{8,20}$/.test(third)) return `/x/spaces/${third.replace(/\/.*/, '')}`
  if (first === 'i' && second === 'web' && third === 'status' && fourth) return `/x/status/${fourth}`
  if (second === 'status' && third && /^\d+$/.test(third)) return `/x/status/${third}`
  if (first === 'explore' || (first === 'i' && second === 'trends')) return '/x/trending'
  if (!X_RESERVED.has(first) && X_USERNAME.test(first)) return `/x/@${first}${second === 'highlights' ? '?tab=highlights' : ''}`
  return null
}

// What typed text opens in the X section: a link, @user, a post id; else X's search
// (which needs an account).
export const resolveXInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null
  const link = resolveXLink(value)
  if (link) return link
  if (/^@?[A-Za-z0-9_]{1,15}$/.test(value) && !/^\d+$/.test(value)) return `/x/@${value.replace(/^@/, '')}`
  if (/^\d{10,25}$/.test(value)) return `/x/status/${value}`
  return `/x/search?q=${encodeURIComponent(value)}`
}

// A TikTok @name.
const TIKTOK_USERNAME = /^[A-Za-z0-9_.]{1,40}$/

// Page of this app for a tiktok.com link, or null.
export const resolveTikTokLink = (input: string): string | null => {
  const url = input.trim().match(/(?:^|\/\/|\.)tiktok\.com\/([^#\s]*)/)
  if (!url) return null
  const [path, query = ''] = url[1].split('?')
  const [first, second, third] = path.split('/').filter(Boolean)
  if (!first) return '/tiktok'
  if (first.startsWith('@')) {
    const username = first.slice(1)
    if ((second === 'video' || second === 'photo') && third && /^\d+$/.test(third)) return `/tiktok/video/${third}`
    return TIKTOK_USERNAME.test(username) ? `/tiktok/@${username}` : null
  }
  if (first === 'explore') return '/tiktok/explore'
  if (first === 'live') return '/tiktok/live'
  if (first === 'tag' && second) return `/tiktok/search?q=${encodeURIComponent(`#${decodeURIComponent(second)}`)}`
  if (first === 'search') {
    const q = new URLSearchParams(query).get('q')
    return q ? `/tiktok/search?q=${encodeURIComponent(q)}` : null
  }
  return null
}

// What typed text opens in the TikTok section: a link, @user, a video id; else TikTok's
// search (which needs an account).
export const resolveTikTokInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null
  const link = resolveTikTokLink(value)
  if (link) return link
  if (/^@[A-Za-z0-9_.]{1,40}$/.test(value)) return `/tiktok/${value}`
  if (/^\d{15,25}$/.test(value)) return `/tiktok/video/${value}`
  return `/tiktok/search?q=${encodeURIComponent(value)}`
}
