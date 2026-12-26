// Keyword as Instagram writes it in /popular/<keyword>/ URLs.
export const popularSlug = (keyword: string) =>
  keyword
    .trim()
    .replace(/^#/, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')

const INSTAGRAM_RESERVED = new Set(['p', 'reel', 'reels', 'tv', 'popular', 'explore', 'accounts', 'stories', 'direct'])

type Rule = (first: string, second?: string, third?: string) => string | null

// In order: the first that knows the link says its page.
const RULES: Rule[] = [
  // /p/<code>/, /reel/<code>/ and /<user>/p/<code>/
  (first, second) => (['p', 'reel', 'reels', 'tv'].includes(first) && second ? `/instagram/p/${second}` : null),
  (_, second, third) => (second && ['p', 'reel'].includes(second) && third ? `/instagram/p/${third}` : null),
  (first, second, third) =>
    first === 'explore' && second === 'locations' && third && /^\d+$/.test(third) ? `/instagram/locations/${third}` : null,
  (first, second) => (first === 'popular' && second ? `/instagram/popular/${encodeURIComponent(second)}` : null),
  (first, second, third) =>
    first === 'explore' && second === 'tags' && third ? `/instagram/popular/${encodeURIComponent(popularSlug(third))}` : null,
  (first) => (INSTAGRAM_RESERVED.has(first) ? null : `/instagram/@${first}`),
]

// Page of this app for an Instagram link, a post code, @username, #tag or text,
// or null for links that are not Instagram's.
export const resolveInstagramLink = (input: string): string | null => {
  const url = input.trim().match(/instagram\.com\/([^?#\s]*)/)
  if (!url) return null

  const [first, second, third] = url[1].split('/').filter(Boolean)
  if (!first) return null
  for (const rule of RULES) {
    const page = rule(first, second, third)
    if (page) return page
  }
  return null
}

export const resolveInstagramInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null

  const link = resolveInstagramLink(value)
  if (link) return link
  if (/^@[\w.]+$/.test(value)) return `/instagram/${value}`
  return `/instagram/search?q=${encodeURIComponent(value)}`
}
