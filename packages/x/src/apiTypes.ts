// Shapes of the JSON the /api/x endpoints return (without ?raw=1).
// Only depends on ./map, so a frontend can import it with `import type`.
import type {
  mapSubtitleTracks,
  mapTweetPage,
  mapUser,
  mapUserHighlights,
  mapUserPosts,
  mapProfileTab,
  mapHome,
  mapPostReplies,
  XPost,
} from './map'
import type { mapArticle } from './mapArticle'
import type { mapCommunity, mapCommunityMedia, mapCommunityPosts } from './mapCommunity'
import type { mapSearch, mapSearchSuggestions, mapSearchUsers } from './mapSearch'
import type { mapTrending, mapTrendingCategories, mapTrendingPlaces, mapTrends } from './mapTrending'
import type { mapBroadcast, mapSpace } from './mapLive'
import type { mapNbaGames, mapNflGames, mapNflStandings } from './mapSports'

export type XProfile = ReturnType<typeof mapUser>
export type XUserRef = NonNullable<XPost['author']>
export type { XPost }
export type XPostBody = NonNullable<XPost['quoted']>
export type XMediaItem = XPost['media'][number]
export type XSubtitles = ReturnType<typeof mapSubtitleTracks>
export type XUserPosts = ReturnType<typeof mapUserPosts>
export type XProfileTab = ReturnType<typeof mapProfileTab>
export type XHome = ReturnType<typeof mapHome>
export type XPostPage = ReturnType<typeof mapTweetPage>
export type XCommunity = ReturnType<typeof mapCommunity>
export type XCommunityPosts = ReturnType<typeof mapCommunityPosts>
export type XSearchUsers = ReturnType<typeof mapSearchUsers>
export type XSearch = ReturnType<typeof mapSearch>
export type XSearchSuggestions = ReturnType<typeof mapSearchSuggestions>
export type XUserHighlights = ReturnType<typeof mapUserHighlights>
export type XTrending = ReturnType<typeof mapTrending>
export type XUserSummary = XSearch['users'][number]
export type XTrendingPlaces = ReturnType<typeof mapTrendingPlaces>
export type XCommunityMedia = ReturnType<typeof mapCommunityMedia>
export type XArticle = ReturnType<typeof mapArticle>
export type XArticleBlock = XArticle['blocks'][number]
export type XBroadcast = ReturnType<typeof mapBroadcast>
export type XSpace = ReturnType<typeof mapSpace>
export type XGames = ReturnType<typeof mapNbaGames> | ReturnType<typeof mapNflGames>
export type XGame = XGames['games'][number]
export type XStandings = ReturnType<typeof mapNflStandings>

export type { ApiCatalog } from '@social-apis/core'
export type XPostReplies = ReturnType<typeof mapPostReplies>
export type XTrends = ReturnType<typeof mapTrends>
export type XTrendingCategories = ReturnType<typeof mapTrendingCategories>
