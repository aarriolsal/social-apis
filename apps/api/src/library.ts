// What users follow and visited, in the database (packages/db): /api/me and /api/library,
// always of the request's user (auth.ts).
//
// Without DATABASE_URL these answer database: false / 503 and the web keeps everything in
// the browser, as before there was a database.

import { Hono, type Context } from 'hono'
import { currentUser, forgetCurrentUser } from './auth'
import { updateUserSettings } from './users'
import {
  clearFollows,
  clearHistory,
  databaseConfigured,
  follow,
  followedPosts,
  importLibrary,
  listLibrary,
  markSeen,
  recordVisit,
  removeVisit,
  startRecorder,
  seenTimes,
  unfollow,
  unreadFollows,
  type Database,
  type LibraryItem,
} from '@social-apis/db'
import { log } from '@social-apis/runtime'
import { isBody, readBody, readJson } from '@social-apis/core/server'

// The database once connected; null until then (or without one).
let database: Database | null = null

// Connects (and migrates) in the background, trying again until the database answers;
// the same connection keeps what passes through the networks run in this process.
export const connectDatabase = (onConnect?: (db: Database) => Promise<unknown>) =>
  startRecorder((db) => {
    database = db
    void onConnect?.(db).catch((error: unknown) => log.error('After connecting to the database', { error }))
  })

// The database, once connected (for the other routes of the gateway).
export const currentDatabase = () => database

const unavailable = (context: Context) =>
  context.json(
    { error: 'database_unavailable', message: databaseConfigured() ? 'The database is not answering yet' : 'No database configured' },
    503,
  )

// The request's user.
export const userOf = (db: Database, context: Context) => currentUser(db, context)

// ---------------------------------------------------------------- input

const KINDS = ['profile', 'post', 'tag', 'search', 'place', 'community']

const text = (value: unknown, max: number) => (typeof value === 'string' && value.length > 0 && value.length <= max ? value : null)

// A text that may be missing (null), or null too when it doesn't fit.
const optional = (value: unknown, max: number) => (value == null ? null : text(value, max))

// What every item must have: a network, a known kind, its key, a label and a path in the app.
const required = (raw: Record<string, unknown>) => {
  const fields = {
    network: text(raw.network, 40),
    kind: text(raw.kind, 20),
    key: text(raw.key, 500),
    label: text(raw.label, 500),
    path: text(raw.path, 1000),
  }
  const { network, kind, key, label, path } = fields
  if (!network || !/^[a-z0-9-]+$/.test(network) || !kind || !KINDS.includes(kind) || !key || !label || !path?.startsWith('/')) return null
  return { network, kind, key, label, path }
}

// An item as the web sends it, checked; null when something doesn't fit.
const parseItem = (value: unknown): LibraryItem | null => {
  if (!isBody(value)) return null
  const fields = required(value)
  if (!fields) return null
  const image = optional(value.image, 2000)
  const at = typeof value.at === 'number' && Number.isFinite(value.at) && value.at > 0 ? value.at : undefined
  return {
    ...fields,
    sublabel: optional(value.sublabel, 500),
    image: image && /^(https?:)?\/\//.test(image) ? image : null,
    account: optional(value.account, 200),
    at,
  }
}

const itemRef = (context: Context) => {
  const { network, kind, key } = context.req.query()
  return network && kind && key ? { network, kind, key } : null
}

// ---------------------------------------------------------------- routes

export const libraryRoutes = new Hono()

// Who is using the app (with what their role allows: `permissions`), and whether things are
// stored in the database (without it there are no roles: everything is allowed).
libraryRoutes.get('/me', async (context) => {
  if (!database) return context.json({ user: null, database: false })
  return context.json({ user: await userOf(database, context), database: true })
})

// The user's preferences, the same in every browser (the web also keeps them in each one, to
// apply them before this answers). Only these, with these values: `null` removes one.
const PREFERENCES: Record<string, (value: unknown) => boolean> = {
  theme: (value) => typeof value === 'string' && ['system', 'light', 'dark'].includes(value),
  language: (value) => typeof value === 'string' && ['system', 'es', 'en'].includes(value),
  sidebar: (value) => typeof value === 'string' && ['expanded', 'collapsed'].includes(value),
  autoplay: (value) => typeof value === 'boolean',
  history: (value) => typeof value === 'boolean',
  subtitles: (value) => typeof value === 'string' && /^(off|[a-z]{2,3}(-[a-z0-9]{2,8})?)$/i.test(value),
}

libraryRoutes.patch('/me/settings', async (context) => {
  if (!database) return unavailable(context)
  const body = await readBody(context)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return context.json({ error: 'Invalid settings' }, 400)
  const entries = Object.entries(body)
  const wrong = entries.filter(([key, value]) => !PREFERENCES[key] || (value !== null && !PREFERENCES[key](value))).map(([key]) => key)
  if (!entries.length || wrong.length) return context.json({ error: `Invalid settings: ${wrong.join(', ') || 'none given'}` }, 400)
  const user = await userOf(database, context)
  const settings = await updateUserSettings(user.id, body)
  // /api/me answers with them right away.
  forgetCurrentUser()
  return context.json({ settings })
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
  const which = item ? { item } : networks?.length ? { networks } : null
  if (!which) return context.json({ error: 'Give network, kind and key, or networks' }, 400)
  await markSeen(database, (await userOf(database, context)).id, which)
  return context.json({ ok: true })
})

libraryRoutes.put('/library/favorites', async (context) => {
  if (!database) return unavailable(context)
  const item = parseItem(await readJson(context))
  if (!item) return context.json({ error: 'Invalid item' }, 400)
  await follow(database, (await userOf(database, context)).id, item)
  return context.json({ ok: true })
})

// One item (?network=&kind=&key=), or everything of some networks (?networks=a,b).
libraryRoutes.delete('/library/favorites', async (context) => {
  if (!database) return unavailable(context)
  const userId = (await userOf(database, context)).id
  const ref = itemRef(context)
  const networks = context.req.query('networks')?.split(',').filter(Boolean)
  if (ref) await unfollow(database, userId, ref)
  else if (networks?.length) await clearFollows(database, userId, networks)
  else return context.json({ error: 'Give network, kind and key, or networks' }, 400)
  return context.json({ ok: true })
})

libraryRoutes.post('/library/history', async (context) => {
  if (!database) return unavailable(context)
  const item = parseItem(await readJson(context))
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
  const body = await readBody(context)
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
