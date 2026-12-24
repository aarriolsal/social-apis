import { enc } from '../../lib/api'

// Paths of its endpoints in the API server (apps/api), under /api/instagram.
export const instagramApi = {
  user: (username: string) => `/api/instagram/users/${enc(username)}`,
  userPosts: (username: string, after: string) => `/api/instagram/users/${enc(username)}/posts?after=${enc(after)}`,
  post: (codeOrId: string) => `/api/instagram/posts/${enc(codeOrId)}`,
  popular: (keyword: string) => `/api/instagram/popular/${enc(keyword)}`,
  searchUsers: (query: string) => `/api/instagram/search/users?q=${enc(query)}`,
  userReels: (username: string, after?: string) => `/api/instagram/users/${enc(username)}/reels${after ? `?after=${enc(after)}` : ''}`,
  similar: (username: string) => `/api/instagram/users/${enc(username)}/similar`,
  comments: (code: string, after: string) => `/api/instagram/posts/${enc(code)}/comments?after=${enc(after)}`,
  related: (code: string, after?: string) => `/api/instagram/posts/${enc(code)}/related${after ? `?after=${enc(after)}` : ''}`,
  location: (id: string) => `/api/instagram/locations/${enc(id)}`,
}
