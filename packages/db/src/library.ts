// What each user follows and visited: the app's «Seguidos» and «Historial».

import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import type { Database } from './client'
import { follows, visits } from './schema'

export type Collection = 'favorites' | 'history'

// An item of a network, as the web shows it (`at`: ms, when followed or last visited).
export type LibraryItem = {
  network: string
  kind: string
  key: string
  label: string
  sublabel?: string | null
  image?: string | null
  path: string
  // History only: the network account (@name) a search was made with.
  account?: string | null
  at?: number
}

// The history keeps this many items per user (the oldest go first).
export const HISTORY_LIMIT = 1000

const fields = (item: LibraryItem) => ({
  network: item.network,
  kind: item.kind,
  key: item.key,
  label: item.label,
  sublabel: item.sublabel ?? null,
  image: item.image ?? null,
  path: item.path,
})

const at = (item: LibraryItem) => (item.at ? new Date(item.at) : new Date())

const sameItem = (table: typeof follows | typeof visits, userId: string, item: Pick<LibraryItem, 'network' | 'kind' | 'key'>) =>
  and(eq(table.userId, userId), eq(table.network, item.network), eq(table.kind, item.kind), sql`lower(${table.key}) = lower(${item.key})`)

// A user's favorites or history, newest first, of `networks` (all when not given).
export const listLibrary = async (db: Database, userId: string, collection: Collection, networks?: string[]) => {
  const table = collection === 'favorites' ? follows : visits
  const when = collection === 'favorites' ? follows.createdAt : visits.visitedAt
  const rows = await db
    .select()
    .from(table)
    .where(and(eq(table.userId, userId), networks?.length ? inArray(table.network, networks) : undefined))
    // Two in the same millisecond: the one added later first, always the same.
    .orderBy(desc(when), desc(table.id))
  return rows.map((row) => ({
    network: row.network,
    kind: row.kind,
    key: row.key,
    label: row.label,
    sublabel: row.sublabel,
    image: row.image,
    path: row.path,
    ...('account' in row ? { account: row.account } : {}),
    at: ('createdAt' in row ? row.createdAt : row.visitedAt).getTime(),
  }))
}

// The unique index on (user, network, kind, lower(key)): what ON CONFLICT targets.
const ITEM_CONFLICT = sql.raw('(user_id, network, kind, lower(key))')

const values = (userId: string, item: LibraryItem) => {
  const row = fields(item)
  return sql`(${userId}, ${row.network}, ${row.kind}, ${row.key}, ${row.label}, ${row.sublabel}, ${row.image}, ${row.path}, ${at(item).toISOString()})`
}

// A visit's row: an item's, and the account it was made with.
const visitValues = (userId: string, item: LibraryItem) => {
  const row = fields(item)
  return sql`(${userId}, ${row.network}, ${row.kind}, ${row.key}, ${row.label}, ${row.sublabel}, ${row.image}, ${row.path}, ${at(item).toISOString()}, ${item.account ?? null})`
}

// Follows an item (again: refreshes how it's shown, keeps when it was first followed).
export const follow = (db: Database, userId: string, item: LibraryItem) =>
  db.execute(sql`
    INSERT INTO follows (user_id, network, kind, key, label, sublabel, image, path, created_at)
    VALUES ${values(userId, item)}
    ON CONFLICT ${ITEM_CONFLICT} DO UPDATE SET
      label = excluded.label, sublabel = excluded.sublabel, image = excluded.image, path = excluded.path`)

// The user saw what an item published (its page), or what every followed item of some
// networks did («Siguiendo»): what came before is no longer new. Only followed items have it.
export const markSeen = (
  db: Database,
  userId: string,
  which: { item: Pick<LibraryItem, 'network' | 'kind' | 'key'> } | { networks: string[] },
) =>
  db
    .update(follows)
    .set({ seenAt: new Date() })
    .where(
      'item' in which ? sameItem(follows, userId, which.item) : and(eq(follows.userId, userId), inArray(follows.network, which.networks)),
    )

// When the user last saw each followed item, by "network:kind:key" (key in lower case).
export const seenTimes = async (db: Database, userId: string) => {
  const rows = await db
    .select({ network: follows.network, kind: follows.kind, key: follows.key, seenAt: follows.seenAt })
    .from(follows)
    .where(eq(follows.userId, userId))
  return Object.fromEntries(rows.map((row) => [`${row.network}:${row.kind}:${row.key.toLowerCase()}`, row.seenAt.toISOString()]))
}

export const unfollow = (db: Database, userId: string, item: Pick<LibraryItem, 'network' | 'kind' | 'key'>) =>
  db.delete(follows).where(sameItem(follows, userId, item))

// Records a visit: the item goes to the top of the history (and counts one more).
export const recordVisit = async (db: Database, userId: string, item: LibraryItem) => {
  await db.execute(sql`
    INSERT INTO visits (user_id, network, kind, key, label, sublabel, image, path, visited_at, account)
    VALUES ${visitValues(userId, item)}
    ON CONFLICT ${ITEM_CONFLICT} DO UPDATE SET
      label = excluded.label, sublabel = excluded.sublabel, image = excluded.image, path = excluded.path, account = excluded.account,
      visited_at = greatest(visits.visited_at, excluded.visited_at), count = visits.count + 1`)
  // Only what's beyond the limit is removed.
  await db.execute(sql`
    DELETE FROM visits WHERE user_id = ${userId} AND id IN (
      SELECT id FROM visits WHERE user_id = ${userId} ORDER BY visited_at DESC OFFSET ${HISTORY_LIMIT}
    )`)
}

export const removeVisit = (db: Database, userId: string, item: Pick<LibraryItem, 'network' | 'kind' | 'key'>) =>
  db.delete(visits).where(sameItem(visits, userId, item))

export const clearHistory = (db: Database, userId: string, networks: string[]) =>
  db.delete(visits).where(and(eq(visits.userId, userId), inArray(visits.network, networks)))

// Stops following everything of some networks.
export const clearFollows = (db: Database, userId: string, networks: string[]) =>
  db.delete(follows).where(and(eq(follows.userId, userId), inArray(follows.network, networks)))

// Brings in what a browser had stored (localStorage) before there was a database. Items
// already there stay; the dates come from the browser.
export const importLibrary = async (
  db: Database,
  userId: string,
  { favorites, history }: { favorites: LibraryItem[]; history: LibraryItem[] },
) => {
  await db.transaction(async (tx) => {
    for (const item of favorites) await follow(tx as unknown as Database, userId, item)
    for (const item of history) {
      await tx.execute(sql`
        INSERT INTO visits (user_id, network, kind, key, label, sublabel, image, path, visited_at, account)
        VALUES ${visitValues(userId, item)}
        ON CONFLICT ${ITEM_CONFLICT} DO UPDATE SET visited_at = greatest(visits.visited_at, excluded.visited_at)`)
    }
  })
  return { favorites: favorites.length, history: history.length }
}

// How much each user has (for the administration's list).
export const userTotals = async (db: Database) => {
  const [followed, visited] = await Promise.all([
    db.select({ userId: follows.userId, total: count() }).from(follows).groupBy(follows.userId),
    db.select({ userId: visits.userId, total: count() }).from(visits).groupBy(visits.userId),
  ])
  const totals: Record<string, { follows: number; visits: number }> = {}
  for (const row of followed) totals[row.userId] = { follows: row.total, visits: 0 }
  for (const row of visited) totals[row.userId] = { follows: totals[row.userId]?.follows ?? 0, visits: row.total }
  return totals
}

// Everything kept here of a user who was deleted (the users service's event): what they
// follow and their history. Safe to run again.
export const forgetUserData = async (db: Database, userId: string) => {
  await db.delete(follows).where(eq(follows.userId, userId))
  await db.delete(visits).where(eq(visits.userId, userId))
}
