// Shapes of the JSON the /api/x endpoints return (without ?raw=1).
// Only depends on ./map, so a frontend can import it with `import type`.
import type { mapCommunity, mapCommunityPosts, mapSearch, mapSearchUsers, mapTrending, mapTweetPage, mapUser, mapUserHighlights, mapUserPosts, XPost } from './map'

export type XProfile = ReturnType<typeof mapUser>
export type XUserRef = NonNullable<XPost['author']>
export type { XPost }
export type XPostBody = NonNullable<XPost['quoted']>
export type XMediaItem = XPost['media'][number]
export type XUserPosts = ReturnType<typeof mapUserPosts>
export type XPostPage = ReturnType<typeof mapTweetPage>
export type XCommunity = ReturnType<typeof mapCommunity>
export type XCommunityPosts = ReturnType<typeof mapCommunityPosts>
export type XSearchUsers = ReturnType<typeof mapSearchUsers>
export type XSearch = ReturnType<typeof mapSearch>
export type XUserHighlights = ReturnType<typeof mapUserHighlights>
export type XTrending = ReturnType<typeof mapTrending>
export type XUserSummary = XSearch['users'][number]

export type { ApiCatalog } from '@social-apis/core'
