import { enc } from '../../lib/api'

// Paths of its endpoints in the API server (apps/api), under /api/threads.
export const threadsApi = {
  userByName: (username: string) => `/api/threads/users?userName=${enc(username)}`,
  userThreads: (id: string) => `/api/threads/users/${enc(id)}/threads`,
  userReplies: (id: string) => `/api/threads/users/${enc(id)}/replies`,
  userMedia: (id: string) => `/api/threads/users/${enc(id)}/media`,
  userReposts: (id: string) => `/api/threads/users/${enc(id)}/reposts`,
  userInterests: (id: string) => `/api/threads/users/${enc(id)}/interests`,
  userLinks: (id: string) => `/api/threads/users/${enc(id)}/links`,
  post: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}`,
  postReplies: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/replies`,
  postParents: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/parents`,
  postRelated: (idOrCode: string) => `/api/threads/posts/${enc(idOrCode)}/related`,
  search: (query: string, sort?: 'top' | 'recent') =>
    `/api/threads/search?q=${enc(query)}${sort ? `&sort=${sort}` : ''}`,
  searchUsers: (query: string) => `/api/threads/search/users?q=${enc(query)}`,
  searchTags: (query: string) => `/api/threads/search/tags?q=${enc(query)}`,
  tag: (tag: string) => `/api/threads/tags/${enc(tag)}`,
  tagProfiles: (tag: string) => `/api/threads/tags/${enc(tag)}/profiles`,
}
