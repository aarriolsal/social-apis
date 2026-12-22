import type { TextLinks } from '../../components/RichText'

// @mentions open the profile; #tags, the tag's page.
export const THREADS_LINKS: TextLinks = {
  mention: (username) => `/threads/@${username}`,
  tag: (tag) => `/threads/tag/${encodeURIComponent(tag)}`,
}

// Turns what the user typed into the page that shows it:
// @user, #tag, a threads.com post or profile URL, or a plain search.
export const resolveThreadsInput = (input: string): string | null => {
  const value = input.trim()
  if (!value) return null

  const postUrl = value.match(/threads\.(?:com|net)\/@[\w.]+\/post\/([\w-]+)/)
  if (postUrl) return `/threads/post/${postUrl[1]}`

  const tagUrl = value.match(/threads\.(?:com|net)\/tag\/([^/?#\s]+)/)
  if (tagUrl) return `/threads/tag/${tagUrl[1]}`

  const profileUrl = value.match(/threads\.(?:com|net)\/@([\w.]+)/)
  if (profileUrl) return `/threads/@${profileUrl[1]}`

  if (/^@[\w.]+$/.test(value)) return `/threads/${value}`
  if (/^#\S+$/.test(value)) return `/threads/tag/${encodeURIComponent(value.slice(1))}`
  return `/threads/search?q=${encodeURIComponent(value)}`
}
