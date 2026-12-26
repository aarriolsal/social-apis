// Shapes of the JSON the /api/threads endpoints return (without ?raw=1).
// Only depends on ./map, so a frontend can import it with `import type`.
import type {
  mapPost,
  mapPostParents,
  mapPostRelated,
  mapPostReplies,
  mapSearchPosts,
  mapSearchProfiles,
  mapSearchTags,
  mapTag,
  mapTagProfiles,
  mapUserInterests,
  mapUserLinks,
  mapUserMedia,
  mapUserProfile,
  mapUserReplies,
  mapUserReposts,
  mapUserThreads,
} from './map'

export type ThreadsPost = ReturnType<typeof mapPost>
export type ThreadsMedia = ThreadsPost['media'][number]
// Posts in lists carry one of these extras, depending on the endpoint.
export type ThreadsListPost = ThreadsPost & {
  in_reply_to?: ThreadsPost | null
  continuation?: ThreadsPost[]
}

export type ThreadsProfile = NonNullable<ReturnType<typeof mapUserProfile>>
export type ThreadsProfileSummary = ReturnType<typeof mapSearchProfiles>['profiles'][number]

export type ThreadsUserThreads = ReturnType<typeof mapUserThreads>
export type ThreadsUserReplies = ReturnType<typeof mapUserReplies>
export type ThreadsUserMedia = ReturnType<typeof mapUserMedia>
export type ThreadsUserReposts = ReturnType<typeof mapUserReposts>
export type ThreadsUserInterests = ReturnType<typeof mapUserInterests>
export type ThreadsUserLinks = ReturnType<typeof mapUserLinks>

export type ThreadsPostReplies = ReturnType<typeof mapPostReplies>
export type ThreadsPostParents = ReturnType<typeof mapPostParents>
export type ThreadsPostRelated = ReturnType<typeof mapPostRelated>

export type ThreadsSearchPosts = ReturnType<typeof mapSearchPosts>
export type ThreadsSearchProfiles = ReturnType<typeof mapSearchProfiles>
export type ThreadsSearchTags = ReturnType<typeof mapSearchTags>
export type ThreadsSearchTag = ThreadsSearchTags['tags'][number]
export type ThreadsTag = ReturnType<typeof mapTag>
export type ThreadsTagProfiles = ReturnType<typeof mapTagProfiles>

export type { ApiCatalog, ApiEndpoint, ApiEndpointParam } from '@social-apis/core'
