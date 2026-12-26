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

const LIVE_ID = /^[A-Za-z0-9]{8,20}$/

// x.com/i/<second>/<third>/<fourth>: communities, lives, spaces, old post links, trends.
const I_PAGES: Record<string, (third: string, fourth: string) => string | null> = {
  communities: (third) => (/^\d+$/.test(third) ? `/x/communities/${third}` : null),
  broadcasts: (third) => (LIVE_ID.test(third) ? `/x/broadcasts/${third}` : null),
  spaces: (third) => (LIVE_ID.test(third) ? `/x/spaces/${third}` : null),
  web: (third, fourth) => (third === 'status' && fourth ? `/x/status/${fourth}` : null),
  trends: () => '/x/trending',
}

// Page of this app for an x.com or twitter.com link, or null.
export const resolveXLink = (input: string): string | null => {
  const url = input.trim().match(/(?:^|\/\/|\.)(?:x|twitter)\.com\/([^?#\s]*)/)
  if (!url) return null
  const [first, second = '', third = '', fourth = ''] = url[1].split('/').filter(Boolean)
  if (!first) return null
  // <user>/status/<id> (also i/status/<id>, as old links have it).
  if (second === 'status' && /^\d+$/.test(third)) return `/x/status/${third}`
  if (first === 'i') return I_PAGES[second]?.(third, fourth) ?? null
  if (first === 'explore') return '/x/trending'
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
