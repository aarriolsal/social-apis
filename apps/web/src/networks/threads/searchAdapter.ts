import type { ThreadsSearchPosts, ThreadsSearchProfiles, ThreadsSearchTags } from '@social-apis/threads/api-types'
import { apiGet } from '../../lib/api'
import { threadsApi } from './api'
import { resolveThreadsInput } from './links'
import { progressive, type SearchAdapter, type Suggestion } from '../../lib/search'
import { t } from '../../lib/i18n'

const MAX_PROFILES = 3
const MAX_TAGS = 3
const MAX_POSTS = 3

const snippet = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 90 ? `${line.slice(0, 90)}…` : line
}

const searchSuggestion = (query: string): Suggestion => ({
  id: `search:${query}`,
  kind: 'search',
  label: t('net.seeAll', { query }),
  path: `/threads/search?q=${encodeURIComponent(query)}`,
})

const profiles = async (query: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const data = await apiGet<ThreadsSearchProfiles>(threadsApi.searchUsers(query), signal)
  return data.profiles.slice(0, MAX_PROFILES).map((profile) => ({
    id: `profile:${profile.id}`,
    kind: 'profile',
    label: profile.username,
    sublabel: profile.full_name || undefined,
    image: profile.profile_pic_url,
    verified: profile.is_verified,
    path: `/threads/@${profile.username}`,
  }))
}

const tags = async (query: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const data = await apiGet<ThreadsSearchTags>(threadsApi.searchTags(query), signal)
  return data.tags.slice(0, MAX_TAGS).map((tag) => ({
    id: `tag:${tag.id}`,
    kind: 'tag',
    label: `#${tag.name}`,
    path: `/threads/tag/${encodeURIComponent(tag.name)}`,
  }))
}

// Threads that match the text: the actual results, before pressing Enter.
const posts = async (query: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const data = await apiGet<ThreadsSearchPosts>(threadsApi.search(query, 'top'), signal)
  return data.threads
    .filter((post) => post.text)
    .slice(0, MAX_POSTS)
    .map((post) => ({
      id: `post:${post.id}`,
      kind: 'post',
      label: `@${post.author.username}`,
      sublabel: snippet(post.text),
      image: post.author.profile_pic_url,
      verified: post.author.is_verified,
      path: `/threads/post/${post.code}`,
    }))
}

const isThreadsLink = (value: string) => /threads\.(com|net)\//.test(value)

export const threadsSearch: SearchAdapter = {
  placeholder: t('threads.placeholder'),
  resolve: resolveThreadsInput,
  resolveLink: (input) => (isThreadsLink(input.trim()) ? resolveThreadsInput(input) : null),
  suggest: async (input, signal, update) => {
    const value = input.trim()

    // Links go straight to their page.
    if (isThreadsLink(value)) {
      const path = resolveThreadsInput(value)
      return path ? [{ id: `link:${path}`, kind: 'post', label: t('net.openLink'), sublabel: value, path }] : []
    }

    // @name: only profiles; #name: only tags.
    if (value.startsWith('@')) {
      const name = value.slice(1)
      return name ? progressive([profiles(name, signal)], update) : []
    }
    if (value.startsWith('#')) {
      const name = value.slice(1)
      return name ? progressive([tags(name, signal)], update) : []
    }

    if (value.length < 2) return []
    const all = searchSuggestion(value)
    const items = await progressive([profiles(value, signal), tags(value, signal), posts(value, signal)], (partial) =>
      update([...partial, all]),
    )
    return [...items, all]
  },
}
