// Paths of x.com that are not profiles.
const X_RESERVED = new Set([
  'i',
  'home',
  'explore',
  'search',
  'hashtag',
  'settings',
  'messages',
  'notifications',
  'login',
  'signup',
  'tos',
  'privacy',
  'intent',
  'share',
  'compose',
])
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
  // An @name opens the profile; any other text is searched (with an account; without
  // one, the search page shows what's trending about it).
  if (/^@[A-Za-z0-9_]{1,15}$/.test(value)) return `/x/${value}`
  if (/^\d{10,25}$/.test(value)) return `/x/status/${value}`
  return `/x/search?q=${encodeURIComponent(value)}`
}
