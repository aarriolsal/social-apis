import { sizeOf } from '@social-apis/core/server'
// Instagram's posts and profiles in the common shape that is kept (see `store` in ./api).
import type { PostRecord, ProfileRecord } from '@social-apis/core/server'
import type { InstagramMediaSummary, InstagramProfile, InstagramProfileSummary } from './api-types'

type Author = { username: string; full_name?: string | null; profile_pic_url?: string | null; is_verified?: boolean | null }

// `owner`: who posted it when the post doesn't say (a profile's own grid).
export const instagramPost = (post: InstagramMediaSummary, owner?: Author | null): PostRecord => {
  const author = post.author ?? owner ?? null
  return {
    network: 'instagram',
    externalId: post.id,
    author: author
      ? {
          username: author.username,
          name: author.full_name ?? null,
          avatarUrl: author.profile_pic_url ?? null,
          verified: author.is_verified ?? null,
        }
      : null,
    text: post.caption,
    createdAt: post.created_at,
    url: post.url,
    path: `/instagram/p/${post.code}`,
    media: post.media.length
      ? post.media.map((item) => ({ type: item.type, url: item.url, thumbnailUrl: item.thumbnail_url, ...sizeOf(item) }))
      : [{ type: post.kind === 'video' ? 'video' : 'photo', url: null, thumbnailUrl: post.thumbnail_url }],
    likes: post.likes,
    replies: post.comments,
    views: post.plays,
  }
}

export const instagramProfile = (profile: InstagramProfile): ProfileRecord => ({
  network: 'instagram',
  username: profile.username,
  externalId: profile.id,
  name: profile.full_name,
  bio: profile.biography,
  avatarUrl: profile.profile_pic_url,
  url: profile.url,
  verified: profile.is_verified,
  followers: profile.followers,
  following: profile.following,
})

// A profile in a list (search, similar accounts): some lists leave out the bio.
export const instagramProfileSummary = (
  profile: Pick<InstagramProfileSummary, 'username' | 'is_verified' | 'url'> & {
    full_name: string | null
    profile_pic_url: string | null
    biography?: string | null
  },
): ProfileRecord => ({
  network: 'instagram',
  username: profile.username,
  name: profile.full_name,
  bio: profile.biography ?? null,
  avatarUrl: profile.profile_pic_url,
  url: profile.url,
  verified: profile.is_verified,
})
