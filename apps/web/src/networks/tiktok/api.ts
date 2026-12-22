import { enc } from '../../lib/api'

// Paths of its endpoints in the API server (apps/api), under /api/tiktok.
export const tiktokApi = {
  user: (username: string) => `/api/tiktok/users/${enc(username)}`,
  video: (id: string) => `/api/tiktok/videos/${enc(id)}`,
  // The MP4 file, through the server (TikTok's files need its cookies).
  media: (id: string) => `/api/tiktok/videos/${enc(id)}/media`,
  categories: () => '/api/tiktok/explore/categories',
  // Each call brings other videos: `batch` only makes the web ask again.
  explore: (category = 120, batch = 0) => `/api/tiktok/explore?category=${category}${batch ? `&batch=${batch}` : ''}`,
  live: () => '/api/tiktok/live',
  // Read in a headless Chrome on the server: a few seconds each.
  userVideos: (username: string, page = 1) => `/api/tiktok/users/${enc(username)}/videos${page > 1 ? `?page=${page}` : ''}`,
  comments: (id: string) => `/api/tiktok/videos/${enc(id)}/comments`,
  related: (id: string) => `/api/tiktok/videos/${enc(id)}/related`,
  // Needs a TikTok account connected in Accounts.
  search: (query: string, type: 'top' | 'videos' | 'users' = 'top') => `/api/tiktok/search?q=${enc(query)}&type=${type}`,
}
