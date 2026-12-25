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
  userVideos: (username: string, cursor?: string) => `/api/tiktok/users/${enc(username)}/videos${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  userReposts: (username: string, cursor?: string) => `/api/tiktok/users/${enc(username)}/reposts${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  userStories: (username: string, cursor?: string) => `/api/tiktok/users/${enc(username)}/stories${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  userPlaylists: (username: string) => `/api/tiktok/users/${enc(username)}/playlists`,
  playlist: (id: string, cursor?: string) => `/api/tiktok/playlists/${enc(id)}${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  commentReplies: (id: string, comment: string, cursor?: string) =>
    `/api/tiktok/videos/${enc(id)}/comments/${enc(comment)}/replies${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  subtitles: (id: string, language: string) => `/api/tiktok/videos/${enc(id)}/subtitles/${enc(language)}`,
  comments: (id: string, cursor?: string) => `/api/tiktok/videos/${enc(id)}/comments${cursor ? `?cursor=${enc(cursor)}` : ''}`,
  // Needs a TikTok account connected in Accounts.
  search: (query: string, type: 'top' | 'videos' | 'users' = 'top', cursor?: string) =>
    `/api/tiktok/search?q=${enc(query)}&type=${type}${cursor ? `&cursor=${enc(cursor)}` : ''}`,
}
