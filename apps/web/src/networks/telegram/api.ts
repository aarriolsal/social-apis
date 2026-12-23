import { enc } from '../../lib/api'

type Cursor = { before?: number | null; after?: number | null; around?: number | null }

const cursor = ({ before, after, around }: Cursor) =>
  before ? `?before=${before}` : after ? `?after=${after}` : around ? `?around=${around}` : ''

// Paths of its endpoints in the API server (apps/api), under /api/telegram.
export const telegramApi = {
  user: (username: string) => `/api/telegram/users/${enc(username)}`,
  searchUsers: (query: string) => `/api/telegram/search/users?q=${enc(query)}`,
  channel: (username: string) => `/api/telegram/channels/${enc(username)}`,
  posts: (username: string, at: Cursor = {}) => `/api/telegram/channels/${enc(username)}/posts${cursor(at)}`,
  search: (username: string, query: string, before?: number | null) =>
    `/api/telegram/channels/${enc(username)}/search?q=${enc(query)}${before ? `&before=${before}` : ''}`,
  post: (username: string, id: number | string) => `/api/telegram/channels/${enc(username)}/posts/${enc(String(id))}`,
  comments: (username: string, id: number | string, limit = 50) =>
    `/api/telegram/channels/${enc(username)}/posts/${enc(String(id))}/comments?limit=${limit}`,
}
