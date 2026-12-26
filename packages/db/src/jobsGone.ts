// Posts of followed profiles that may have been deleted, and what their own page answered.
import { sql } from 'drizzle-orm'
import type { Database } from './client'

// Posts of followed profiles that may have been deleted: the profile's latest refresh
// brought its list, and they fell inside it (between the oldest and newest it showed) but
// weren't in it. Their own page says whether they still exist. Not again within the hour
// of a first «not found» (a second one confirms it).
export const goneCandidates = async (db: Database, networks: string[], limit: number) => {
  if (!networks.length) return []
  const rows = await db.execute<{ id: number; network: string; external_id: string; url: string | null }>(sql`
    WITH refreshed AS (
      SELECT t.network, lower(t.key) AS author, t.last_run,
        min(p.created_at) AS oldest, max(p.created_at) AS newest
      FROM crawl_targets t JOIN posts p ON p.network = t.network AND lower(p.author_username) = lower(t.key) AND p.last_seen >= t.last_run
      WHERE t.source = 'follow' AND t.kind = 'profile' AND t.last_ok >= t.last_run
        -- What the refresh brought is stored a moment after it answers.
        AND t.last_ok < now() - interval '2 minutes'
        AND t.network IN (${sql.join(
          networks.map((network) => sql`${network}`),
          sql`, `,
        )})
      GROUP BY t.network, lower(t.key), t.last_run
    )
    SELECT p.id, p.network, p.external_id, p.url
    FROM refreshed r JOIN posts p ON p.network = r.network AND lower(p.author_username) = r.author
    WHERE p.deleted_at IS NULL AND p.last_seen < r.last_run AND p.first_seen < r.last_run
      AND p.created_at > r.oldest AND p.created_at < r.newest
      AND p.created_at > now() - interval '30 days'
      AND (p.missing_at IS NULL OR p.missing_at < now() - interval '1 hour')
    ORDER BY p.missing_at NULLS LAST, p.created_at DESC
    LIMIT ${limit}`)
  return [...rows].map((row) => ({
    id: Number(row.id),
    network: String(row.network),
    externalId: String(row.external_id),
    url: row.url == null ? null : String(row.url),
  }))
}

// What a post's own page answered: there (it stays), or not found (missing the first time,
// deleted the second).
export const markChecked = (db: Database, id: number, found: boolean) =>
  db.execute(
    found
      ? sql`UPDATE posts SET missing_at = NULL WHERE id = ${id}`
      : sql`UPDATE posts SET
          deleted_at = CASE WHEN missing_at IS NOT NULL THEN now() ELSE NULL END,
          missing_at = coalesce(missing_at, now())
        WHERE id = ${id}`,
  )
