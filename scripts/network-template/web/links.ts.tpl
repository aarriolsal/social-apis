import type { TextLinks } from '../../components/RichText'

// A @name it accepts.
const USERNAME = /^[A-Za-z0-9_.]{1,40}$/

// Page of this app for a link of __NAME__ (a profile: __HOST__/@name), or null to open it there.
export const resolve__PASCAL__Link = (input: string): string | null => {
  const url = input.trim().match(/(?:^|\/\/)(?:www\.)?__HOSTRE__\/@?([^/?#\s]+)/i)
  return url && USERNAME.test(url[1]) ? `/__ID__/@${url[1]}` : null
}

// What Enter opens in its search box: a link, a @name, or the search of what was typed.
export const resolve__PASCAL__Input = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null
  const link = resolve__PASCAL__Link(value)
  if (link) return link
  const name = value.replace(/^@/, '')
  if (value.startsWith('@') && USERNAME.test(name)) return `/__ID__/@${name}`
  return `/__ID__/search?q=${encodeURIComponent(value)}`
}

// Where @mentions, #tags and links in its posts open.
export const __UPPER___LINKS: TextLinks = {
  mention: (username) => `/__ID__/@${username}`,
  tag: (tag) => `/search?q=${encodeURIComponent(`#${tag}`)}`,
  url: resolve__PASCAL__Link,
}
