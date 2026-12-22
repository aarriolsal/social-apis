import { enc } from '../../lib/api'

// Paths of its endpoints in the API server (apps/api), under /api/threads.
export const threadsApi = {
  user: (username: string) => `/api/threads/users/${enc(username)}`,
  userThreads: (username: string) => `/api/threads/users/${enc(username)}/threads`,
  userReplies: (username: string) => `/api/threads/users/${enc(username)}/replies`,
  userMedia: (username: string) => `/api/threads/users/${enc(username)}/media`,
  userReposts: (username: string) => `/api/threads/users/${enc(username)}/reposts`,
  userInterests: (username: string) => `/api/threads/users/${enc(username)}/interests`,
  userLinks: (username: string) => `/api/threads/users/${enc(username)}/links`,
  post: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}`,
  postReplies: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/replies`,
  postParents: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/parents`,
  postRelated: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/related`,
  search: (query: string, sort?: 'top' | 'recent') => `/api/threads/search?q=${enc(query)}${sort ? `&sort=${sort}` : ''}`,
  searchUsers: (query: string) => `/api/threads/search/users?q=${enc(query)}`,
  searchTags: (query: string) => `/api/threads/search/tags?q=${enc(query)}`,
  tag: (tag: string) => `/api/threads/tags/${enc(tag)}`,
  tagProfiles: (tag: string) => `/api/threads/tags/${enc(tag)}/profiles`,
}
