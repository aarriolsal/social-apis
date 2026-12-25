// What users follow and visited, in the database (packages/db): /api/me, /api/users and
// /api/library. While there is no login, each request belongs to the default user, or to
// the one in the x-user-id header (to try several users).
//
// Without DATABASE_URL these answer database: false / 503 and the web keeps everything in
// the browser, as before there was a database.

import { Hono, type Context } from 'hono'
import {
  clearHistory,
  createUser,
  databaseConfigured,
  defaultUser,
  findUser,
  follow,
  followedPosts,
  importLibrary,
  listLibrary,
  listUsers,
  markSeen,
  recordVisit,
  removeVisit,
  startRecorder,
  seenTimes,
  unfollow,
  unreadFollows,
  updateUserSettings,
  type Database,
  type LibraryItem,
} from '@social-apis/db'

// The database once connected; null until then (or without one).
let database: Database | null = null

// Connects (and migrates) in the background, trying again until the database answers;
// the same connection keeps what passes through the networks run in this process.
export const connectDatabase = () =>
  startRecorder((db) => {
    database = db
  })

// The database, once connected (for the other routes of the gateway).
export const currentDatabase = () => database

const unavailable = (context: Context) =>
  context.json(
    { error: 'database_unavailable', message: databaseConfigured() ? 'The database is not answering yet' : 'No database configured' },
    503,
  )

// The request's user: the one in x-user-id if it exists, else the default one.
export const userOf = async (db: Database, context: Context) => {
  const asked = context.req.header('x-user-id')
  const found = asked && /^[0-9a-f-]{36}$/i.test(asked) ? await findUser(db, asked) : null
  return found ?? defaultUser(db)
}

// ---------------------------------------------------------------- input

const KINDS = ['profile', 'post', 'tag', 'search', 'place', 'community']

const text = (value: unknown, max: number) => (typeof value === 'string' && value.length > 0 && value.length <= max ? value : null)

// An item as the web sends it, checked; null when something doesn't fit.
const parseItem = (value: unknown): LibraryItem | null => {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const network = text(raw.network, 40)
  const kind = text(raw.kind, 20)
  const key = text(raw.key, 500)
  const label = text(raw.label, 500)
  const path = text(raw.path, 1000)
  if (!network || !/^[a-z0-9-]+$/.test(network) || !kind || !KINDS.includes(kind) || !key || !label || !path?.startsWith('/')) return null
  const image = raw.image == null ? null : text(raw.image, 2000)
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? raw.at : undefined
  return {
    network,
    kind,
    key,
    label,
    sublabel: raw.sublabel == null ? null : text(raw.sublabel, 500),
    image: image && /^(https?:)?\/\//.test(image) ? image : null,
    path,
    account: raw.account == null ? null : text(raw.account, 200),
    at,
  }
}

const itemRef = (context: Context) => {
  const { network, kind, key } = context.req.query()
  return network && kind && key ? { network, kind, key } : null
}

// ---------------------------------------------------------------- routes

export const libraryRoutes = new Hono()

// Who is using the app, and whether things are stored in the database.
libraryRoutes.get('/me', async (context) => {
  if (!database) return context.json({ user: null, database: false })
  return context.json({ user: await userOf(database, context), database: true })
})

// The user's preferences, the same in every browser (the web also keeps them in each one, to
// apply them before this answers). Only these, with these values: `null` removes one.
const PREFERENCES: Record<string, (value: unknown) => boolean> = {
  theme: (value) => ['system', 'light', 'dark'].includes(value as string),
  language: (value) => ['system', 'es', 'en'].includes(value as string),
  sidebar: (value) => ['expanded', 'collapsed'].includes(value as string),
  autoplay: (value) => typeof value === 'boolean',
  subtitles: (value) => typeof value === 'string' && /^(off|[a-z]{2,3}(-[a-z0-9]{2,8})?)$/i.test(value),
}

libraryRoutes.patch('/me/settings', async (context) => {
  if (!database) return unavailable(context)
  const body = (await context.req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body || typeof body !== 'object' || Array.isArray(body)) return context.json({ error: 'Invalid settings' }, 400)
  const entries = Object.entries(body)
  const wrong = entries.filter(([key, value]) => !PREFERENCES[key] || (value !== null && !PREFERENCES[key](value))).map(([key]) => key)
  if (!entries.length || wrong.length) return context.json({ error: `Invalid settings: ${wrong.join(', ') || 'none given'}` }, 400)
  const user = await userOf(database, context)
  return context.json({ settings: await updateUserSettings(database, user.id, body) })
})

libraryRoutes.get('/users', async (context) => (database ? context.json({ users: await listUsers(database) }) : unavailable(context)))

libraryRoutes.post('/users', async (context) => {
  if (!database) return unavailable(context)
  const body = (await context.req.json().catch(() => null)) as { name?: unknown } | null
  const name = text(body?.name, 80)?.trim()
  if (!name) return context.json({ error: 'Invalid name' }, 400)
  return context.json({ user: await createUser(database, name) }, 201)
})

// Everything the user follows and visited, newest first.
libraryRoutes.get('/library', async (context) => {
  if (!database) return unavailable(context)
  const user = await userOf(database, context)
  const [favorites, history] = await Promise.all([listLibrary(database, user.id, 'favorites'), listLibrary(database, user.id, 'history')])
  return context.json({ user, favorites, history })
})

// «Para ti» from what was kept: the latest posts of what the user follows (the background
// jobs keep them fresh). The web shows them at once and then what the networks bring.
libraryRoutes.get('/library/feed', async (context) => {
  if (!database) return unavailable(context)
  const limit = Number(context.req.query('limit')) || 200
  return context.json(await followedPosts(database, (await userOf(database, context)).id, { limit }))
})

// What the followed items published since the user last saw each one: the total, how many
// each (only those with something new) and when the user last saw every followed item
// (`seen`, by "network:kind:key" with the key in lower case).
libraryRoutes.get('/library/unread', async (context) => {
  if (!database) return unavailable(context)
  const userId = (await userOf(database, context)).id
  const [unread, seen] = await Promise.all([unreadFollows(database, userId), seenTimes(database, userId)])
  return context.json({ ...unread, seen })
})

// The user saw what a followed item published (?network=&kind=&key=), or what all of them
// of some networks did (?networks=a,b).
libraryRoutes.post('/library/seen', async (context) => {
  if (!database) return unavailable(context)
  const item = itemRef(context)
  const networks = context.req.query('networks')?.split(',').filter(Boolean)
  if (!item && !networks?.length) return context.json({ error: 'Give network, kind and key, or networks' }, 400)
  await markSeen(database, (await userOf(database, context)).id, item ? { item } : { networks: networks! })
  return context.json({ ok: true })
})

libraryRoutes.put('/library/favorites', async (context) => {
  if (!database) return unavailable(context)
  const item = parseItem(await context.req.json().catch(() => null))
  if (!item) return context.json({ error: 'Invalid item' }, 400)
  await follow(database, (await userOf(database, context)).id, item)
  return context.json({ ok: true })
})

libraryRoutes.delete('/library/favorites', async (context) => {
  if (!database) return unavailable(context)
  const ref = itemRef(context)
  if (!ref) return context.json({ error: 'Missing network, kind or key' }, 400)
  await unfollow(database, (await userOf(database, context)).id, ref)
  return context.json({ ok: true })
})

libraryRoutes.post('/library/history', async (context) => {
  if (!database) return unavailable(context)
  const item = parseItem(await context.req.json().catch(() => null))
  if (!item) return context.json({ error: 'Invalid item' }, 400)
  const userId = (await userOf(database, context)).id
  // Opening a followed item's page is seeing what it published.
  await Promise.all([recordVisit(database, userId, item), markSeen(database, userId, { item })])
  return context.json({ ok: true })
})

// One item (?network=&kind=&key=), or all of some networks (?networks=a,b).
libraryRoutes.delete('/library/history', async (context) => {
  if (!database) return unavailable(context)
  const userId = (await userOf(database, context)).id
  const ref = itemRef(context)
  const networks = context.req.query('networks')?.split(',').filter(Boolean)
  if (ref) await removeVisit(database, userId, ref)
  else if (networks?.length) await clearHistory(database, userId, networks)
  else return context.json({ error: 'Give network, kind and key, or networks' }, 400)
  return context.json({ ok: true })
})

// What a browser stored before the database (localStorage), brought in once.
libraryRoutes.post('/library/import', async (context) => {
  if (!database) return unavailable(context)
  const body = (await context.req.json().catch(() => null)) as { favorites?: unknown[]; history?: unknown[] } | null
  const items = (list: unknown) =>
    Array.isArray(list)
      ? list
          .slice(0, 5000)
          .map(parseItem)
          .filter((item): item is LibraryItem => item !== null)
      : []
  const imported = await importLibrary(database, (await userOf(database, context)).id, {
    favorites: items(body?.favorites),
    history: items(body?.history),
  })
  return context.json({ ok: true, imported })
})
