// Shapes of the JSON the /api/instagram endpoints return (without ?raw=1).
// Only depends on ./map, so a frontend can import it with `import type`.
import type {
  mapLocation,
  mapMedia,
  mapPopular,
  mapPostComments,
  mapProfileReels,
  mapPost,
  mapProfile,
  mapProfilePosts,
  mapRelatedReels,
  mapSearchUsers,
  mapSimilarAccounts,
} from './map'

export type InstagramMediaSummary = ReturnType<typeof mapMedia>
export type InstagramMediaItem = InstagramMediaSummary['media'][number]
export type InstagramProfile = ReturnType<typeof mapProfile>
export type InstagramPost = ReturnType<typeof mapPost>
export type InstagramProfilePosts = ReturnType<typeof mapProfilePosts>
export type InstagramComment = InstagramPost['comment_list'][number]
export type InstagramProfileReels = ReturnType<typeof mapProfileReels>
export type InstagramPostComments = ReturnType<typeof mapPostComments>
export type InstagramPopular = ReturnType<typeof mapPopular>
export type InstagramSearchUsers = ReturnType<typeof mapSearchUsers>
export type InstagramProfileSummary = InstagramSearchUsers['profiles'][number]
export type InstagramUserRef = InstagramPost['tagged'][number]
export type InstagramSimilarAccounts = ReturnType<typeof mapSimilarAccounts>
export type InstagramRelatedReels = ReturnType<typeof mapRelatedReels>
export type InstagramLocation = ReturnType<typeof mapLocation>

export type { ApiCatalog } from '@social-apis/core'
