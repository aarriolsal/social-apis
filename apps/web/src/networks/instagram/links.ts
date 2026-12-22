// Keyword as Instagram writes it in /popular/<keyword>/ URLs.
export const popularSlug = (keyword: string) =>
  keyword
    .trim()
    .replace(/^#/, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')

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
