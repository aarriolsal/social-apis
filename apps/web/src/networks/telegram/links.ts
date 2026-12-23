import type { TextLinks } from '../../components/RichText'

// A public @name: 4-32 letters, digits and underscores, starting with a letter.
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/

// Page of this app for a t.me or telegram.me link (a channel, group, person or post), or
// null (invite links, sticker packs… open in Telegram).
export const resolveTelegramLink = (input: string): string | null => {
  const url = input.trim().match(/(?:^|\/\/)(?:www\.)?(?:t|telegram)\.me\/([^?#\s]*)/i)
  if (!url) return null
  const parts = url[1].split('/').filter(Boolean)
  if (parts[0] === 's') parts.shift()
  const [name, id] = parts
  if (!name || !USERNAME.test(name)) return null
  return id && /^\d+$/.test(id) ? `/telegram/@${name}/${id}` : `/telegram/@${name}`
}

// What Enter opens in the Telegram section: a link, or the @name typed. Without an account
// Telegram can't search everything, so other text goes to the general search.
export const resolveTelegramInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null
  const link = resolveTelegramLink(value)
  if (link) return link
  const name = value.replace(/^@/, '')
  if (USERNAME.test(name)) return `/telegram/@${name}`
  return `/search?q=${encodeURIComponent(value)}&tab=telegram`
}

// @mentions open the profile; #tags, which only search inside one channel, the general
// search; t.me links open here.
export const TELEGRAM_LINKS: TextLinks = {
  mention: (username) => `/telegram/@${username}`,
  tag: (tag) => `/search?q=${encodeURIComponent(`#${tag}`)}`,
  url: resolveTelegramLink,
}
