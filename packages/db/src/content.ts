// The content that passed through the APIs (profiles, posts, their hashtags, mentions and
// links, and their figures over time), shared by every user: storing it and pruning it. The
// search over it is in contentSearch.ts and contentProfiles.ts, «Para ti» in contentFollows.ts.

import { sql } from 'drizzle-orm'
import type { ContentSource, PostRecord, ProfileRecord } from '@social-apis/core/server'
import { rowsAs, type Database, type Executor } from './client'
import { count, date } from './contentValues'
import { extractHashtags, extractLinks, extractMentions, normalizeTag } from './contentText'

// The common shapes every network's answers are turned into.
export type { ContentSource, PostRecord, ProfileRecord } from '@social-apis/core/server'

const MAX_TEXT = 20_000
// Figures are noted at most this often per profile or post.
const SNAPSHOT_EVERY = '1 hour'

const upsertProfile = async (db: Executor, profile: ProfileRecord) => {
  const rows = await db.execute<{ id: number }>(sql`
    INSERT INTO profiles (network, username, external_id, name, bio, avatar_url, url, verified, followers, following, posts_count)
    VALUES (${profile.network}, ${profile.username}, ${profile.externalId ?? null}, ${profile.name ?? null}, ${profile.bio ?? null},
            ${profile.avatarUrl ?? null}, ${profile.url ?? null}, ${profile.verified ?? null}, ${count(profile.followers)},
            ${count(profile.following)}, ${count(profile.postsCount)})
    ON CONFLICT (network, lower(username)) DO UPDATE SET
      username = excluded.username,
      external_id = coalesce(excluded.external_id, profiles.external_id),
      name = coalesce(excluded.name, profiles.name),
      bio = coalesce(excluded.bio, profiles.bio),
      avatar_url = coalesce(excluded.avatar_url, profiles.avatar_url),
      url = coalesce(excluded.url, profiles.url),
      verified = coalesce(excluded.verified, profiles.verified),
      followers = coalesce(excluded.followers, profiles.followers),
      following = coalesce(excluded.following, profiles.following),
      posts_count = coalesce(excluded.posts_count, profiles.posts_count),
      last_seen = now()
    RETURNING id`)
  const id = rows[0].id
  if (profile.followers != null || profile.postsCount != null) {
    await db.execute(sql`
      INSERT INTO metric_snapshots (profile_id, followers, following, posts_count)
      SELECT ${id}, ${count(profile.followers)}, ${count(profile.following)}, ${count(profile.postsCount)}
      WHERE NOT EXISTS (SELECT 1 FROM metric_snapshots WHERE profile_id = ${id} AND at > now() - ${SNAPSHOT_EVERY}::interval)`)
  }
  return id
}

// The author's row, created with what the post says about them when it's new.
const authorId = async (db: Executor, post: PostRecord) => {
  if (!post.author?.username) return null
  const rows = await db.execute<{ id: number }>(sql`
    INSERT INTO profiles (network, username, name, avatar_url, verified)
    VALUES (${post.network}, ${post.author.username}, ${post.author.name ?? null}, ${post.author.avatarUrl ?? null}, ${post.author.verified ?? null})
    ON CONFLICT (network, lower(username)) DO UPDATE SET
      name = coalesce(profiles.name, excluded.name),
      avatar_url = coalesce(excluded.avatar_url, profiles.avatar_url),
      last_seen = now()
    RETURNING id`)
  return rows[0].id
}

const mediaJson = (post: PostRecord) =>
  JSON.stringify(
    (post.media ?? []).map((item) => ({
      type: item.type,
      url: item.url,
      thumbnail_url: item.thumbnailUrl ?? null,
      ...(item.width && item.height ? { width: item.width, height: item.height } : {}),
    })),
  )

// What the text contains, from scratch (it may have grown or been edited): hashtags, mentions
// and links, from the text kept and from what the network said apart.
const storeTextParts = async (db: Executor, id: number, kept: string, post: PostRecord) => {
  await db.execute(sql`DELETE FROM post_hashtags WHERE post_id = ${id}`)
  const tags = new Set([
    ...extractHashtags(kept),
    ...(post.hashtags ?? []).map(normalizeTag).filter((tag) => tag.length > 0 && tag.length <= 100),
  ])
  for (const tag of tags) {
    await db.execute(sql`
      WITH tag AS (
        INSERT INTO hashtags (tag) VALUES (${tag}) ON CONFLICT (tag) DO UPDATE SET tag = excluded.tag RETURNING id
      )
      INSERT INTO post_hashtags (post_id, hashtag_id) SELECT ${id}, id FROM tag ON CONFLICT DO NOTHING`)
  }
  await db.execute(sql`DELETE FROM post_mentions WHERE post_id = ${id}`)
  for (const username of new Set([...extractMentions(kept), ...(post.mentions ?? []).filter((name) => /^[\w.]{1,40}$/.test(name))]))
    await db.execute(sql`INSERT INTO post_mentions (post_id, username) VALUES (${id}, ${username}) ON CONFLICT DO NOTHING`)
  await db.execute(sql`DELETE FROM post_links WHERE post_id = ${id}`)
  for (const link of extractLinks([kept, ...(post.links ?? [])].join(' ')))
    await db.execute(sql`INSERT INTO post_links (post_id, url, domain) VALUES (${id}, ${link.url}, ${link.domain}) ON CONFLICT DO NOTHING`)
}

// Its counts now, at most one snapshot per SNAPSHOT_EVERY (for growth over time).
const snapshotMetrics = async (db: Executor, id: number, post: PostRecord) => {
  if (![post.likes, post.replies, post.reposts, post.views].some((value) => value != null)) return
  await db.execute(sql`
    INSERT INTO metric_snapshots (post_id, likes, replies, reposts, views)
    SELECT ${id}, ${count(post.likes)}, ${count(post.replies)}, ${count(post.reposts)}, ${count(post.views)}
    WHERE NOT EXISTS (SELECT 1 FROM metric_snapshots WHERE post_id = ${id} AND at > now() - ${SNAPSHOT_EVERY}::interval)`)
}

const upsertPost = async (db: Executor, post: PostRecord, source?: ContentSource) => {
  const text = post.text.slice(0, MAX_TEXT)
  const media = mediaJson(post)
  const profileId = await authorId(db, post)
  const rows = await db.execute<{ id: number }>(sql`
    INSERT INTO posts (network, external_id, profile_id, author_username, author_name, text, created_at, url, path, media, likes, replies, reposts, views)
    VALUES (${post.network}, ${post.externalId}, ${profileId}, ${post.author?.username ?? null}, ${post.author?.name ?? null}, ${text},
            ${date(post.createdAt)}, ${post.url ?? null}, ${post.path}, ${media}::text::jsonb, ${count(post.likes)}, ${count(post.replies)},
            ${count(post.reposts)}, ${count(post.views)})
    ON CONFLICT (network, external_id) DO UPDATE SET
      profile_id = coalesce(excluded.profile_id, posts.profile_id),
      author_username = coalesce(excluded.author_username, posts.author_username),
      author_name = coalesce(excluded.author_name, posts.author_name),
      -- Some lists only bring a part of the text: keep the longest seen.
      text = CASE WHEN length(excluded.text) >= length(posts.text) THEN excluded.text ELSE posts.text END,
      created_at = coalesce(excluded.created_at, posts.created_at),
      url = coalesce(excluded.url, posts.url),
      media = CASE WHEN jsonb_array_length(excluded.media) > 0 THEN excluded.media ELSE posts.media END,
      likes = coalesce(excluded.likes, posts.likes),
      replies = coalesce(excluded.replies, posts.replies),
      reposts = coalesce(excluded.reposts, posts.reposts),
      views = coalesce(excluded.views, posts.views),
      last_seen = now(),
      -- Seen again: it wasn't deleted after all.
      missing_at = NULL,
      deleted_at = NULL
    RETURNING id, text`)
  const [{ id, text: kept }] = rowsAs<{ id: number; text: string }>(rows)

  await storeTextParts(db, id, kept, post)

  if (source?.kind && source.key) {
    await db.execute(sql`
      INSERT INTO post_sources (post_id, network, kind, key) VALUES (${id}, ${post.network}, ${source.kind}, ${source.key}) ON CONFLICT DO NOTHING`)
  }

  await snapshotMetrics(db, id, post)
}

// Keeps what an answer contained. Each item in its own transaction: a bad one doesn't
// lose the rest.
export const storeContent = async (
  db: Database,
  { profiles = [], posts = [], source }: { profiles?: ProfileRecord[]; posts?: PostRecord[]; source?: ContentSource },
) => {
  for (const profile of profiles) if (profile.username) await db.transaction((tx) => upsertProfile(tx, profile))
  for (const post of posts) if (post.externalId && post.path) await db.transaction((tx) => upsertPost(tx, post, source))
}

// ---------------------------------------------------------------- retention

// Removes posts not seen for `days`, except those of followed profiles, and old figures;
// then hashtags no post uses and profiles with nothing left not seen for that long.
export const pruneContent = async (db: Database, days: number) => {
  const cutoff = sql`now() - ${`${days} days`}::interval`
  const removed = await db.execute<{ id: number }>(sql`
    DELETE FROM posts p WHERE p.last_seen < ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.network = p.network AND f.kind = 'profile' AND lower(f.key) = lower(p.author_username))
    RETURNING p.id`)
  await db.execute(sql`DELETE FROM metric_snapshots WHERE at < ${cutoff}`)
  await db.execute(sql`DELETE FROM hashtags h WHERE NOT EXISTS (SELECT 1 FROM post_hashtags ph WHERE ph.hashtag_id = h.id)`)
  await db.execute(sql`
    DELETE FROM profiles pr WHERE pr.last_seen < ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM posts WHERE profile_id = pr.id)
      AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.network = pr.network AND f.kind = 'profile' AND lower(f.key) = lower(pr.username))`)
  return { posts: removed.length }
}
