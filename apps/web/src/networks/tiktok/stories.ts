import type { StoredPost } from '@social-apis/db/api-types'
import type { TikTokVideo } from '@social-apis/tiktok/api-types'
import { tiktokApi } from './api'

// A story as the viewer shows it, whether TikTok gave it now or it was kept in the archive.
export type Story = {
  id: string
  // The video to play (through the app), or null for a photo story.
  video: string | null
  image: string | null
  text: string
  created_at: string | null
  author: { username: string; name: string; avatar: string | null } | null
  plays: number | null
  likes: number | null
  comments: number | null
  shares: number | null
}

export const liveStory = (video: TikTokVideo): Story => ({
  id: video.id,
  video: video.kind === 'video' ? tiktokApi.media(video.id) : null,
  image: video.kind === 'photos' ? (video.images[0] ?? video.cover_url) : video.cover_url,
  text: video.description,
  created_at: video.created_at,
  author: video.author ? { username: video.author.username, name: video.author.name, avatar: video.author.avatar_url } : null,
  plays: video.stats.plays,
  likes: video.stats.likes,
  comments: video.stats.comments,
  shares: video.stats.shares,
})

export const keptStory = (post: StoredPost): Story => {
  const first = post.media[0]
  return {
    id: post.id,
    video: first?.type === 'video' ? first.url : null,
    image: first?.type === 'video' ? first.thumbnail_url : (first?.url ?? null),
    text: post.text,
    created_at: post.created_at,
    author: post.author
      ? { username: post.author.username, name: post.author.name ?? post.author.username, avatar: post.author.avatar_url }
      : null,
    plays: post.views,
    likes: post.likes,
    comments: post.replies,
    shares: post.reposts,
  }
}

const time = (story: Story) => (story.created_at ? Date.parse(story.created_at) : 0)

// In the order they were posted, as the viewer plays them (oldest first).
export const inOrder = (stories: Story[]) => [...stories].sort((a, b) => time(a) - time(b))

// Today's and the kept ones together, each once (today's have the fresher counts), newest first.
export const allStories = (live: Story[], kept: Story[]) => {
  const byId = new Map(kept.map((story) => [story.id, story]))
  for (const story of live) byId.set(story.id, story)
  return [...byId.values()].sort((a, b) => time(b) - time(a))
}
