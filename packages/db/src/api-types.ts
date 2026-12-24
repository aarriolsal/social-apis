// Shapes of the JSON /api/content/* returns (the archive of kept content). Plain types,
// so the web can import them without the database code.

export type StoredPost = {
  network: string
  id: string
  author: { username: string; name: string | null; avatar_url: string | null; verified: boolean } | null
  text: string
  created_at: string | null
  url: string | null
  // Where it opens in the app.
  path: string
  // width / height: when the network gave them (older posts may lack them).
  media: { type: string; url: string | null; thumbnail_url: string | null; width?: number; height?: number }[]
  likes: number | null
  replies: number | null
  reposts: number | null
  views: number | null
  first_seen: string
  last_seen: string
  // When it was found deleted (its network says it no longer exists), if it was.
  deleted_at: string | null
}

export type StoredProfile = {
  network: string
  username: string
  name: string | null
  bio: string | null
  avatar_url: string | null
  url: string | null
  verified: boolean
  followers: number | null
  following: number | null
  posts_count: number | null
  // How many of its posts are kept.
  posts_kept: number
  first_seen: string
  last_seen: string
}

export type ContentSearch = {
  query: string
  hashtag: string | null
  hashtags: string[]
  total: number
  offset: number
  posts: StoredPost[]
}
// What the kept posts of a search add up to (a topic of the collection page).
export type PostStats = {
  query: string
  total: number
  // Published today and in the last 7 days.
  today: number
  week: number
  days: { day: string; posts: number }[]
  networks: { network: string; posts: number }[]
  authors: { network: string; username: string; name: string | null; avatar_url: string | null; posts: number }[]
}
export type ProfileSearch = { query: string; profiles: StoredProfile[] }
export type ProfileHistory = {
  profile: StoredProfile
  snapshots: { at: string; followers: number | null; following: number | null; posts_count: number | null }[]
  posts: StoredPost[]
}
export type TopHashtags = { hashtags: { tag: string; posts: number; networks: string[] }[] }
export type ContentStats = {
  posts: number
  profiles: number
  hashtags: number
  snapshots: number
  oldest: string | null
  networks: { network: string; posts: number; profiles: number }[]
  retention_days: number
}

// «Para ti» from the database: the posts of what the user follows, each with the followed
// items it comes from ("network:kind:key").
export type FollowedPosts = { posts: (StoredPost & { items: string[] })[] }

// The «Estadísticas» page (/api/stats), over the last days (and a network).
export type Stats = {
  days: string[]
  totals: { posts: number; new_posts: number; profiles: number; hashtags: number; deleted: number }
  // Posts first kept each day, by network.
  daily: { day: string; network: string; posts: number }[]
  // Where the posts kept in the period came from (a trend, a search, a tag page…).
  origins: { kind: string; posts: number }[]
  hashtags: { tag: string; posts: number }[]
  // When the posts of the period were published: day of the week (1 Monday … 7) and hour.
  hours: { dow: number; hour: number; posts: number }[]
  // Average likes and views per post published in the period, by network.
  engagement: { network: string; posts: number; likes: number | null; views: number | null }[]
  // Each topic of the collection page: its posts published each day.
  topics: { query: string; days: { day: string; posts: number }[] }[]
  // The followed profiles' followers, the last count of each day.
  followers: {
    network: string
    username: string
    name: string | null
    avatar_url: string | null
    points: { day: string; followers: number }[]
  }[]
  // Posts whose views grew most in the period (between their first and last count in it).
  growing: { network: string; id: string; path: string; author: string | null; text: string; gained: number; views: number }[]
  // The background jobs' runs each day.
  runs: { day: string; ok: number; failed: number; posts: number }[]
}
