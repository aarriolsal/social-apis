// Reading Telegram's HTML: its text, numbers, styles and rich text (map.ts and mapPost.ts).
import { HTMLElement, NodeType, parse, type Node } from 'node-html-parser'

export const notNull = <T>(value: T | null | undefined): value is T => value != null

// An address only if it is a web one (pictures drawn in the page are left out).
export const httpUrl = (value: string | null | undefined) => (value?.startsWith('http') ? value : null)

export const dom = (html: string) => parse(html, { blockTextElements: { script: false, style: false, noscript: false } })

export const text = (element: HTMLElement | null | undefined) => element?.textContent.replace(/\s+/g, ' ').trim() || null

const SCALES: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 }

// '9 642 222', '9.64M', '4.25K', '1,234' → a number (rounded for K/M/B).
export const parseCount = (value: string | null | undefined): number | null => {
  const match = value?.replace(/[\s\u00a0,]/g, '').match(/^([\d.]+)([KMB])?$/i)
  if (!match) return null
  const scale = SCALES[match[2]?.toUpperCase() ?? ''] ?? 1
  return Math.round(Number(match[1]) * scale)
}

// The url(...) of an inline background-image.
export const backgroundUrl = (element: HTMLElement | null | undefined) => {
  const url = element?.getAttribute('style')?.match(/background-image:url\('([^']+)'\)/)?.[1]
  return url ? (url.startsWith('//') ? `https:${url}` : url) : null
}

export const styleNumber = (element: HTMLElement | null | undefined, property: string) => {
  const value = element?.getAttribute('style')?.match(new RegExp(`(?:^|;)\\s*${property}:([\\d.]+)(px|%)`))
  return value ? { value: Number(value[1]), unit: value[2] } : null
}

// '0:42' or '1:02:03' → seconds.
export const seconds = (value: string | null) => {
  if (!value) return null
  const parts = value.trim().split(':').map(Number)
  return parts.every((part) => Number.isFinite(part)) ? parts.reduce((total, part) => total * 60 + part, 0) : null
}

// ---------------------------------------------------------------- rich text

export type TelegramLink = { text: string; url: string }

// A message's text as plain text (line breaks kept, emoji as characters) and the links in
// it whose text is not the address itself ("caught" → https://t.me/…), so they aren't lost.
export const richText = (element: HTMLElement | null) => {
  if (!element) return { text: '', links: [] as TelegramLink[] }
  const links: TelegramLink[] = []
  const walk = (node: Node): string => {
    if (node.nodeType === NodeType.TEXT_NODE) return node.textContent
    if (!(node instanceof HTMLElement)) return ''
    const tag = node.tagName?.toLowerCase()
    if (tag === 'br') return '\n'
    // Emoji: Telegram draws them as images with the character inside <b>.
    if (node.classList.contains('emoji')) return node.querySelector('b')?.textContent ?? node.textContent
    const inner = node.childNodes.map(walk).join('')
    if (tag === 'a') {
      const href = node.getAttribute('href')
      if (href && !href.startsWith('?q=') && inner.trim() && inner.trim() !== href && !href.endsWith(inner.trim()))
        links.push({ text: inner.trim(), url: href })
      // Hashtag links point at the channel's search: keep the tag as text.
    }
    return inner
  }
  return {
    text: walk(element)
      .replace(/\u00a0/g, ' ')
      .trim(),
    links,
  }
}
