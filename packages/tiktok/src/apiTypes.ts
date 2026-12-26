// Shapes of the JSON the /api/tiktok endpoints return (without ?raw=1).
// Only depends on ./map, so a frontend can import it with `import type`.
import type {
  mapCategories,
  mapCommentReplies,
  mapComments,
  mapExplore,
  mapLive,
  mapPlaylistPage,
  mapSearch,
  mapUser,
  mapUserPlaylists,
  mapUserReposts,
  mapUserStories,
  mapUserVideos,
  TikTokVideo,
} from './map'

export type TikTokProfile = NonNullable<ReturnType<typeof mapUser>>
export type { TikTokVideo }
export type TikTokUserVideos = ReturnType<typeof mapUserVideos>
export type TikTokUserReposts = ReturnType<typeof mapUserReposts>
export type TikTokUserStories = ReturnType<typeof mapUserStories>
export type TikTokUserPlaylists = ReturnType<typeof mapUserPlaylists>
export type TikTokPlaylistSummary = TikTokUserPlaylists['playlists'][number]
export type TikTokPlaylistPage = ReturnType<typeof mapPlaylistPage>
export type TikTokComments = ReturnType<typeof mapComments>
export type TikTokComment = TikTokComments['comments'][number]
export type TikTokCommentReplies = ReturnType<typeof mapCommentReplies>
export type TikTokCategories = ReturnType<typeof mapCategories>
export type TikTokExplore = ReturnType<typeof mapExplore>
export type TikTokLive = ReturnType<typeof mapLive>
export type TikTokLiveRoom = TikTokLive['rooms'][number]
export type TikTokSearch = ReturnType<typeof mapSearch>
export type TikTokSearchUser = TikTokSearch['users'][number]

export type { ApiCatalog } from '@social-apis/core'
