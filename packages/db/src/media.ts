// The copies of the archive's photos and videos (media_copies): which addresses still need
// one, saving what happened with each, how much space they take and which go first when
// there's no room. The files themselves are in the storage; this only knows where.

import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from './client'
import { mediaCopies } from './schema'

export type MediaCandidate = { network: string; url: string; url_hash: string; video: boolean }
export type MediaCopy = typeof mediaCopies.$inferSelect

// Tried this many times, an address that failed is left alone; and never twice in a day.
export const MEDIA_ATTEMPTS = 3

const hashOf = (column: ReturnType<typeof sql>) => sql`encode(sha256(convert_to(${column}, 'UTF8')), 'hex')`

// Addresses of the kept posts and profiles without a copy, the most recently seen first (their
// links are the likeliest to still work): the pictures of posts, the covers of videos, the
// videos themselves only if asked, and the profiles' pictures after them.
export const mediaCandidates = async (
  db: Database,
  { networks, videos, limit }: { networks: string[]; videos: boolean; limit: number },
): Promise<MediaCandidate[]> => {
  if (!networks.length || limit <= 0) return []
  const list = sql.join(
    networks.map((network) => sql`${network}`),
    sql`, `,
  )
  const rows = await db.execute<{ network: string; url: string; url_hash: string; video: boolean }>(sql`
    WITH items AS (
      SELECT p.network, m.value->>'url' AS url, m.value->>'type' = 'video' AS video, p.last_seen AS seen
        FROM posts p, jsonb_array_elements(p.media) m WHERE p.network IN (${list})
      UNION ALL
      SELECT p.network, m.value->>'thumbnail_url', false, p.last_seen
        FROM posts p, jsonb_array_elements(p.media) m WHERE p.network IN (${list})
      UNION ALL
      SELECT network, avatar_url, false, last_seen - interval '30 days' FROM profiles WHERE network IN (${list})
    ), wanted AS (
      SELECT DISTINCT ON (url) network, url, video, seen, ${hashOf(sql`url`)} AS url_hash
        FROM items
        WHERE url LIKE 'https://%' AND length(url) < 4096 AND (${videos} OR NOT video)
        ORDER BY url, seen DESC
    )
    SELECT network, url, url_hash, video FROM wanted w
      WHERE NOT EXISTS (
        SELECT 1 FROM media_copies c WHERE c.url_hash = w.url_hash
          AND (c.state <> 'failed' OR c.attempts >= ${MEDIA_ATTEMPTS} OR c.checked_at > now() - interval '1 day')
      )
      ORDER BY seen DESC NULLS LAST
      LIMIT ${limit}
  `)
  return [...rows].map((row) => ({ network: row.network, url: row.url, url_hash: row.url_hash, video: Boolean(row.video) }))
}

// What happened with an address: saved (where, how big, what), or failed or skipped (why).
export const recordMediaCopy = async (
  db: Database,
  copy: {
    url_hash: string
    network: string
    url: string
    state: 'saved' | 'failed' | 'skipped'
    key?: string
    bytes?: number
    content_type?: string
    note?: string
  },
) => {
  const values = {
    urlHash: copy.url_hash,
    network: copy.network,
    url: copy.url,
    state: copy.state,
    key: copy.key ?? null,
    bytes: copy.bytes ?? 0,
    contentType: copy.content_type ?? null,
    note: copy.note ?? null,
  }
  await db
    .insert(mediaCopies)
    .values(values)
    .onConflictDoUpdate({
      target: mediaCopies.urlHash,
      set: { ...values, attempts: sql`${mediaCopies.attempts} + 1`, checkedAt: new Date(), createdAt: new Date() },
    })
}

// The saved copy of an address, if there is one.
export const savedMediaCopy = async (db: Database, urlHash: string) =>
  (
    await db
      .select({ key: mediaCopies.key, contentType: mediaCopies.contentType, bytes: mediaCopies.bytes })
      .from(mediaCopies)
      .where(and(eq(mediaCopies.urlHash, urlHash), eq(mediaCopies.state, 'saved')))
      .limit(1)
  )[0] ?? null

// How many and how big, per network, and how many couldn't be copied.
export const mediaUsage = async (db: Database) => {
  const rows = await db
    .select({
      network: mediaCopies.network,
      state: mediaCopies.state,
      count: sql<number>`count(*)::int`,
      bytes: sql<number>`coalesce(sum(${mediaCopies.bytes}), 0)::bigint`,
    })
    .from(mediaCopies)
    .groupBy(mediaCopies.network, mediaCopies.state)
  const networks: Record<string, { saved: number; bytes: number; failed: number; skipped: number }> = {}
  for (const row of rows) {
    const entry = (networks[row.network] ??= { saved: 0, bytes: 0, failed: 0, skipped: 0 })
    entry[row.state] = Number(row.count)
    if (row.state === 'saved') entry.bytes = Number(row.bytes)
  }
  const bytes = Object.values(networks).reduce((sum, entry) => sum + entry.bytes, 0)
  const saved = Object.values(networks).reduce((sum, entry) => sum + entry.saved, 0)
  return { saved, bytes, networks }
}

// The oldest saved copies (the first to go when there's no room).
export const oldestMediaCopies = (db: Database, limit: number) =>
  db
    .select({ urlHash: mediaCopies.urlHash, key: mediaCopies.key, bytes: mediaCopies.bytes })
    .from(mediaCopies)
    .where(eq(mediaCopies.state, 'saved'))
    .orderBy(asc(mediaCopies.createdAt), asc(mediaCopies.urlHash))
    .limit(limit)

export const forgetMediaCopies = async (db: Database, urlHashes: string[]) => {
  if (urlHashes.length) await db.delete(mediaCopies).where(inArray(mediaCopies.urlHash, urlHashes))
}

// Every saved copy's place in the bucket (to empty it), a page at a time.
export const savedMediaKeys = (db: Database, limit: number) =>
  db
    .select({ urlHash: mediaCopies.urlHash, key: mediaCopies.key })
    .from(mediaCopies)
    .where(eq(mediaCopies.state, 'saved'))
    .orderBy(asc(mediaCopies.urlHash))
    .limit(limit)

// The ones that weren't saved, forgotten (emptying everything).
export const forgetUnsavedMedia = async (db: Database) => {
  await db.delete(mediaCopies).where(sql`${mediaCopies.state} <> 'saved'`)
}
