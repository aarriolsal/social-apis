// The shapes of /api/__ID__ for the web (types only: no server code goes with them).
import type { mapPost, mapSearchUsers, mapUser, mapUserPosts } from './map'

export type __PASCAL__User = ReturnType<typeof mapUser>
export type __PASCAL__Post = ReturnType<typeof mapPost>
export type __PASCAL__UserPosts = ReturnType<typeof mapUserPosts>
export type __PASCAL__SearchUsers = ReturnType<typeof mapSearchUsers>
