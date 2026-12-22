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
