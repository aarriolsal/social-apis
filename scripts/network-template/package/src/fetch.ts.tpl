// Each resource of __NAME__, raw as it answers (./types), or null when it doesn't exist. The
// paths are an example: use those its own web requests.
import { getJson } from './client'
import type { Raw__PASCAL__Post, Raw__PASCAL__User } from './types'

export const fetchUser = ({ username }: { username: string }) => getJson<Raw__PASCAL__User>(`/api/users/${encodeURIComponent(username)}`)

export const fetchUserPosts = async ({ username }: { username: string }) => {
  const user = await fetchUser({ username })
  if (!user) return null
  const posts = await getJson<Raw__PASCAL__Post[]>(`/api/users/${encodeURIComponent(username)}/posts`)
  return { user, posts: posts ?? [] }
}

export const fetchPost = ({ id }: { id: string }) => getJson<Raw__PASCAL__Post>(`/api/posts/${encodeURIComponent(id)}`)

export const searchUsers = async ({ query }: { query: string }) =>
  (await getJson<Raw__PASCAL__User[]>(`/api/search/users?q=${encodeURIComponent(query)}`)) ?? []
