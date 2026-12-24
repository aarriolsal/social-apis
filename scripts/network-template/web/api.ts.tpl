import { enc } from '../../lib/api'

// Paths of its endpoints in the API server (apps/api), under /api/__ID__.
export const __CAMEL__Api = {
  user: (username: string) => `/api/__ID__/users/${enc(username)}`,
  posts: (username: string) => `/api/__ID__/users/${enc(username)}/posts`,
  post: (id: string) => `/api/__ID__/posts/${enc(id)}`,
  searchUsers: (query: string) => `/api/__ID__/search/users?q=${enc(query)}`,
}
