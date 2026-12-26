// A TikTok @name.
const TIKTOK_USERNAME = /^[A-Za-z0-9_.]{1,40}$/

type Parts = { first: string; second?: string; third?: string; query: string }

// A profile, or one of its videos or photo posts.
const profileLink = ({ first, second, third }: Parts) => {
  const username = first.slice(1)
  if ((second === 'video' || second === 'photo') && third && /^\d+$/.test(third)) return `/tiktok/video/${third}`
  return TIKTOK_USERNAME.test(username) ? `/tiktok/@${username}` : null
}

const searchLink = ({ query }: Parts) => {
  const q = new URLSearchParams(query).get('q')
  return q ? `/tiktok/search?q=${encodeURIComponent(q)}` : null
}

// By the link's first segment ('@' for any profile).
const BY_FIRST: Record<string, (parts: Parts) => string | null> = {
  '@': profileLink,
  explore: () => '/tiktok/explore',
  live: () => '/tiktok/live',
  tag: ({ second }) => (second ? `/tiktok/search?q=${encodeURIComponent(`#${decodeURIComponent(second)}`)}` : null),
  search: searchLink,
}

// Page of this app for a tiktok.com link, or null.
export const resolveTikTokLink = (input: string): string | null => {
  const url = input.trim().match(/(?:^|\/\/|\.)tiktok\.com\/([^#\s]*)/)
  if (!url) return null
  const [path, query = ''] = url[1].split('?')
  const [first, second, third] = path.split('/').filter(Boolean)
  if (!first) return '/tiktok'
  return BY_FIRST[first.startsWith('@') ? '@' : first]?.({ first, second, third, query }) ?? null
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
