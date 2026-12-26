// What is read from a post's text: its hashtags, mentions and links.

// #tags: a letter, then letters, digits or underscores (any alphabet).
// Not after a letter, digit, &, / or = (inside a word, an entity or a link).
const HASHTAG = /(?:^|[^\p{L}\p{N}_&/=])#([\p{L}][\p{L}\p{N}_]{0,99})/gu
const MENTION = /(?:^|[^\p{L}\p{N}_.@])@([A-Za-z0-9_](?:[A-Za-z0-9_.]{0,38}[A-Za-z0-9_])?)/gu
const LINK = /https?:\/\/[^\s<>"'«»]+/g

// A hashtag as it's kept: lower case, without accents (so #Otán and #otan are one).
export const normalizeTag = (tag: string) => tag.replace(/^#/, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export const extractHashtags = (text: string) => [...new Set([...text.matchAll(HASHTAG)].map((match) => normalizeTag(match[1])))]
export const extractMentions = (text: string) => [...new Set([...text.matchAll(MENTION)].map((match) => match[1]))]
// Each link once (its domain comes from it, so the address alone says if it is the same).
export const extractLinks = (text: string) => [
  ...new Map(
    [...text.matchAll(LINK)]
      .map((match) => match[0].replace(/[).,;:!?»]+$/, ''))
      .filter((url) => url.length <= 2000)
      .flatMap((url) => {
        try {
          return [{ url, domain: new URL(url).hostname.replace(/^www\./, '').toLowerCase() }]
        } catch {
          return []
        }
      })
      .map((link) => [link.url, link] as const),
  ).values(),
]
