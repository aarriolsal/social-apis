import type {
  InstagramLocation,
  InstagramMediaSummary,
  InstagramPopular,
  InstagramComment,
  InstagramPost,
  InstagramPostComments,
  InstagramProfile,
  InstagramProfilePosts,
} from '@social-apis/instagram/apiTypes'
import { apiGet } from '../../lib/api'
import { instagramApi } from './api'
import type { CommentPage, FeedComment, FeedEntry, FeedLoader, FeedPage, FeedSource } from '../../lib/feed'

// Instagram ids carry their creation time (ms since its 2011-08-24 epoch, shifted 23 bits),
// which profile grids leave out.
const IG_EPOCH_MS = 1314220021721
const dateFromId = (id: string) => {
  try {
    const ms = Number(BigInt(id) >> 23n) + IG_EPOCH_MS
    return ms > IG_EPOCH_MS && ms < Date.now() + 86_400_000 ? new Date(ms).toISOString() : null
  } catch {
    return null
  }
}

const detail = (code: string, signal: AbortSignal) => apiGet<InstagramPost>(instagramApi.post(code), signal)

const commentOf = (comment: InstagramComment): FeedComment => ({
  id: comment.id,
  author: {
    name: comment.author?.full_name || comment.author?.username || 'Instagram',
    handle: comment.author?.username ?? null,
    avatar: comment.author?.profile_pic_url ?? null,
    verified: Boolean(comment.author?.is_verified),
  },
  text: comment.text,
  image: comment.gif_url,
  created_at: comment.created_at,
  likes: comment.likes,
  replies: comment.replies,
})

const commentsAfter =
  (code: string, cursor: string) =>
  async (signal: AbortSignal): Promise<CommentPage> => {
    const page = await apiGet<InstagramPostComments>(instagramApi.comments(code, cursor), signal)
    return {
      comments: page.comments.map(commentOf),
      next: page.next_cursor && page.comments.length ? commentsAfter(code, page.next_cursor) : undefined,
    }
  }

// The comments its page brings, then the rest page by page. Instagram's total also counts
// replies, which it doesn't list here.
const postComments = (post: InstagramPost): CommentPage => ({
  comments: post.comment_list.map(commentOf),
  next: post.comments_cursor ? commentsAfter(post.code, post.comments_cursor) : undefined,
})

// A post's comments. `code`: its URL code or numeric id (archived posts keep the id).
export const instagramComments =
  (code: string) =>
  async (signal: AbortSignal): Promise<CommentPage> =>
    postComments(await detail(code, signal))

// The followed profile fills in what its own posts leave out; a collab's author is someone
// else (their name and picture, not the profile's).
const authorOf = (post: InstagramMediaSummary, fallback?: InstagramProfile): FeedEntry['author'] => {
  const author = post.author
  if (author && author.username !== fallback?.username)
    return {
      name: author.full_name || author.username,
      handle: author.username,
      avatar: author.profile_pic_url ?? null,
      verified: Boolean(author.is_verified),
    }
  // The post's own author first, then the profile, for each thing either may leave out.
  const people = [author, fallback].filter((person) => person != null)
  return {
    name: people.map((person) => person.full_name).find(Boolean) || people.map((person) => person.username).find(Boolean) || 'Instagram',
    handle: people[0]?.username ?? null,
    avatar: people.map((person) => person.profile_pic_url).find((url) => url != null) ?? null,
    verified: people.some((person) => person.is_verified),
  }
}

// Profile grids bring only the cover, without counts: the post itself has them (and the same
// request then serves its comments, from the API's cache).
const detailLoader = (post: InstagramMediaSummary): FeedEntry['loadDetail'] =>
  post.media.length && post.likes != null && post.comments != null
    ? undefined
    : async (signal) => {
        const full = await detail(post.code, signal)
        return { media: full.media, likes: full.likes, replies: full.comments, views: full.plays, created_at: full.created_at ?? undefined }
      }

const FORMATS: Record<string, FeedEntry['format']> = { carousel: 'carousel', video: 'video' }

export const instagramEntry = (post: InstagramMediaSummary, fallbackAuthor?: InstagramProfile): FeedEntry => ({
  id: post.id,
  network: 'instagram',
  path: `/instagram/p/${post.code}`,
  author: authorOf(post, fallbackAuthor),
  text: post.caption ?? '',
  created_at: post.created_at ?? dateFromId(post.id),
  media: post.media,
  loadDetail: detailLoader(post),
  cover: post.thumbnail_url,
  likes: post.likes,
  replies: post.comments,
  views: post.plays,
  format: FORMATS[post.kind ?? ''] ?? null,
  loadComments: instagramComments(post.code),
})

// A post from its own page: its comments are already there.
export const instagramPostEntry = (post: InstagramPost): FeedEntry => ({
  ...instagramEntry(post),
  loadComments: async () => postComments(post),
})

// A profile's posts after `cursor`, 12 at a time, as its grid pages. `show`: which go in
// (its «Publicaciones» leave out the reels, which have their own tab).
const profilePosts =
  (profile: InstagramProfile, cursor: string, show: (post: InstagramMediaSummary) => boolean = () => true) =>
  async (signal: AbortSignal): Promise<FeedPage> => {
    const page = await apiGet<InstagramProfilePosts>(instagramApi.userPosts(profile.username, cursor), signal)
    return {
      entries: page.posts.filter(show).map((post) => instagramEntry(post, profile)),
      next: page.next_cursor ? profilePosts(profile, page.next_cursor, show) : undefined,
    }
  }

// A profile's grid: the posts its page brings, then the rest.
export const profileGrid =
  (profile: InstagramProfile, show: (post: InstagramMediaSummary) => boolean = () => true): FeedSource =>
  async () => ({
    entries: profile.posts.filter(show).map((post) => instagramEntry(post, profile)),
    next: profile.posts_cursor ? profilePosts(profile, profile.posts_cursor, show) : undefined,
  })

// A profile's whole grid by its @name (more of an author under their post).
export const userGrid =
  (username: string): FeedSource =>
  async (signal) =>
    profileGrid(await apiGet<InstagramProfile>(instagramApi.user(username), signal))(signal)

type ReelsPage = { reels: InstagramMediaSummary[]; next_cursor: string | null }

// Reels of an endpoint page after page (a profile's, those related to a reel).
export const reelPages =
  (pathFor: (cursor?: string) => string, cursor?: string): FeedSource =>
  async (signal) => {
    const page = await apiGet<ReelsPage>(pathFor(cursor), signal)
    return {
      entries: page.reels.map((reel) => instagramEntry(reel)),
      next: page.next_cursor ? reelPages(pathFor, page.next_cursor) : undefined,
    }
  }

export const instagramFeed: FeedLoader = async (item, signal) => {
  if (item.kind === 'tag') {
    const popular = await apiGet<InstagramPopular>(instagramApi.popular(item.key), signal)
    return { entries: popular.reels.map((reel) => instagramEntry(reel)) }
  }
  if (item.kind === 'place') {
    const place = await apiGet<InstagramLocation>(instagramApi.location(item.key), signal)
    return { entries: place.posts.map((post) => instagramEntry(post)) }
  }
  if (item.kind !== 'profile') return { entries: [] }
  const profile = await apiGet<InstagramProfile>(instagramApi.user(item.key), signal)
  return profileGrid(profile)(signal)
}
