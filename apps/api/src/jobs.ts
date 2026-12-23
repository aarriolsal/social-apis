// The collection page's API (/api/jobs): how the background jobs go, the collections set
// up by hand, the Telegram index, the runs and the settings.

import { Hono, type Context } from 'hono'
import {
  addSchedule,
  addTarget,
  collectionStats,
  getTarget,
  jobStats,
  listRuns,
  listTargets,
  removeTarget,
  removeTargetById,
  runTargetNow,
  saveSettings,
  setSourceInterval,
  updateTarget,
  type TargetSource,
} from '@social-apis/db'
import type { CollectParam, NetworkApi } from '@social-apis/core/server'
import { currentDatabase } from './library'
import { currentSettings, MIN_PACE_MS, RUNS_KEPT_DAYS, SETTING_LIMITS } from './worker'

const unavailable = (context: Context) =>
  context.json({ error: 'database_unavailable', message: 'No database (or not answering yet)' }, 503)

const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/
// How often a collection can run: from every half hour to once a week.
const INTERVAL = [30, 7 * 24 * 60] as const

// Items a network refreshes (followed or collected by hand): what to ask for them.
const ITEM_KINDS: Record<string, { label: string; param: CollectParam; prefix: string }> = {
  profile: { label: 'Perfil', param: { name: 'key', label: 'Usuario', placeholder: '@usuario' }, prefix: '@' },
  tag: { label: 'Hashtag o tema', param: { name: 'key', label: 'Hashtag', placeholder: '#tema' }, prefix: '#' },
  place: { label: 'Lugar', param: { name: 'key', label: 'ID del lugar', placeholder: '212988663' }, prefix: '' },
  community: { label: 'Comunidad', param: { name: 'key', label: 'ID de la comunidad', placeholder: '1493446837214187523' }, prefix: '' },
}

export type CollectorInfo = { network: string; kind: string; group: 'trend' | 'search' | 'item'; label: string; params: CollectParam[] }

const collectorsOf = (apis: NetworkApi[]): CollectorInfo[] =>
  apis.flatMap((api) => [
    ...Object.entries(api.collect).map(([kind, collector]) => ({
      network: api.id,
      kind,
      group: collector.group,
      label: collector.label,
      params: collector.params,
    })),
    ...Object.keys(api.refresh)
      .filter((kind) => ITEM_KINDS[kind])
      .map((kind) => ({ network: api.id, kind, group: 'item' as const, label: ITEM_KINDS[kind].label, params: [ITEM_KINDS[kind].param] })),
  ])

const intParam = (value: string | undefined, fallback: number) => {
  const number = Number(value)
  return Number.isInteger(number) && number >= 0 ? number : fallback
}

export const jobRoutes = (apis: NetworkApi[]) => {
  const routes = new Hono()
  const byId = new Map(apis.map((api) => [api.id, api]))
  const collectors = collectorsOf(apis)

  // The summary: settings, jobs by network and source, latest errors, posts per day and
  // what comes next.
  routes.get('/', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const [settings, stats, collection] = await Promise.all([currentSettings(db), jobStats(db), collectionStats(db)])
    return context.json({ settings, ...stats, ...collection })
  })

  // What can be collected by hand, by network.
  routes.get('/collectors', (context) => context.json({ collectors }))

  // Jobs of a kind: ?source=follow | schedule | index (the Telegram index), &network=.
  routes.get('/targets', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const source = context.req.query('source')
    const sources: TargetSource[] | undefined =
      source === 'index' ? ['seed', 'discovered'] : source === 'follow' || source === 'schedule' ? [source] : undefined
    const network = source === 'index' ? 'telegram' : context.req.query('network') || null
    return context.json({ targets: await listTargets(db, { network, sources }) })
  })

  // A new collection: body { network, kind, values, interval } (minutes).
  routes.post('/schedules', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const body = (await context.req.json().catch(() => null)) as {
      network?: unknown
      kind?: unknown
      values?: unknown
      interval?: unknown
    } | null
    const collector = collectors.find((item) => item.network === body?.network && item.kind === body?.kind)
    if (!collector) return context.json({ error: 'Unknown collector' }, 400)
    const given = (body?.values && typeof body.values === 'object' ? body.values : {}) as Record<string, unknown>
    const values: Record<string, string> = {}
    for (const param of collector.params) {
      const raw = typeof given[param.name] === 'string' ? (given[param.name] as string).trim() : (param.default ?? '')
      if (param.options && !param.options.some((option) => option.value === raw))
        return context.json({ error: `Invalid ${param.name}` }, 400)
      if (!param.options && (!raw || raw.length > 100)) return context.json({ error: `Invalid ${param.name}` }, 400)
      values[param.name] = raw
    }
    const interval = Number(body?.interval)
    if (!Number.isInteger(interval) || interval < INTERVAL[0] || interval > INTERVAL[1])
      return context.json({ error: `Invalid interval: ${INTERVAL[0]}-${INTERVAL[1]} minutes` }, 400)

    const api = byId.get(collector.network)!
    let key: string
    let name: string
    if (collector.group === 'item') {
      const item = ITEM_KINDS[collector.kind]
      key = values.key.replace(/^[@#]/, '')
      if (!/^[\p{L}\p{N}_.-]{1,100}$/u.test(key)) return context.json({ error: 'Invalid key' }, 400)
      name = `${item.prefix}${key}`
      values.key = key
    } else {
      // The values make the key: the same collection twice is the same one.
      key = collector.params.map((param) => `${param.name}=${values[param.name]}`).join('&')
      name = api.collect[collector.kind].title(values)
    }
    const target = await addSchedule(db, {
      network: collector.network,
      kind: collector.kind,
      key,
      name,
      params: values,
      intervalMinutes: interval,
    })
    return context.json({ ok: true, target }, 201)
  })

  // Pauses or resumes a job, or changes a collection's interval: body { state?, interval? }.
  routes.patch('/targets/:id', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const id = intParam(context.req.param('id'), 0)
    const body = (await context.req.json().catch(() => null)) as { state?: unknown; interval?: unknown } | null
    const state = body?.state === 'active' || body?.state === 'paused' ? body.state : undefined
    const interval = body?.interval === undefined ? undefined : Number(body.interval)
    if (interval !== undefined && (!Number.isInteger(interval) || interval < INTERVAL[0] || interval > INTERVAL[1]))
      return context.json({ error: 'Invalid interval' }, 400)
    const target = await updateTarget(db, id, { state, intervalMinutes: interval })
    return target ? context.json({ ok: true, target }) : context.json({ error: 'Not found' }, 404)
  })

  // Runs a job at the next round (within half a minute).
  routes.post('/targets/:id/run', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const target = await runTargetNow(db, intParam(context.req.param('id'), 0))
    return target ? context.json({ ok: true, target }) : context.json({ error: 'Not found' }, 404)
  })

  // Removes a collection or an index's channel (what users follow goes when they unfollow it).
  routes.delete('/targets/:id', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const target = await getTarget(db, intParam(context.req.param('id'), 0))
    if (!target) return context.json({ error: 'Not found' }, 404)
    if (target.source === 'follow') return context.json({ error: 'Followed by someone: unfollow it instead' }, 409)
    await removeTargetById(db, target.id)
    return context.json({ ok: true })
  })

  // Adds a Telegram channel to the index by hand (body { key }: its @name or t.me link).
  routes.post('/targets', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const body = (await context.req.json().catch(() => null)) as { key?: unknown } | null
    const key =
      typeof body?.key === 'string'
        ? body.key
            .trim()
            .replace(/^@/, '')
            .replace(/^(?:https?:\/\/)?(?:t|telegram)\.me\/(?:s\/)?/i, '')
            .split(/[/?#]/)[0]
        : ''
    if (!USERNAME.test(key)) return context.json({ error: 'Invalid channel name' }, 400)
    const settings = await currentSettings(db)
    // Checked like a found one (pending) before it's read.
    const target = await addTarget(db, {
      network: 'telegram',
      kind: 'profile',
      key,
      source: 'seed',
      state: 'pending',
      intervalMinutes: settings.indexMinutes,
      note: 'Añadido a mano',
    })
    return context.json({ ok: true, target }, 201)
  })

  // Takes a channel out of the index by name (?network=&kind=&key=).
  routes.delete('/targets', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const { network, kind, key } = context.req.query()
    if (!network || !kind || !key) return context.json({ error: 'Missing network, kind or key' }, 400)
    const found = (await listTargets(db, { network })).find(
      (target) => target.kind === kind && target.key.toLowerCase() === key.toLowerCase() && target.source !== 'schedule',
    )
    if (found?.source === 'follow') return context.json({ error: 'Followed by someone: unfollow it instead' }, 409)
    await removeTarget(db, { network, kind, key })
    return context.json({ ok: true })
  })

  // The latest runs: ?network=&target=&failed=1&offset=&limit=.
  routes.get('/runs', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const query = context.req.query()
    return context.json({
      kept_days: RUNS_KEPT_DAYS,
      ...(await listRuns(db, {
        network: query.network || null,
        target: intParam(query.target, 0) || null,
        failed: query.failed === '1',
        limit: intParam(query.limit, 50),
        offset: intParam(query.offset, 0),
      })),
    })
  })

  // The settings and what each can be.
  routes.get('/settings', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    return context.json({ settings: await currentSettings(db), limits: SETTING_LIMITS, min_pace_ms: MIN_PACE_MS })
  })

  // Changes some: body { paused?, followMinutes?, indexMinutes?, telegramIndexMax?, … }.
  routes.put('/settings', async (context) => {
    const db = currentDatabase()
    if (!db) return unavailable(context)
    const body = (await context.req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return context.json({ error: 'Invalid body' }, 400)
    const changes: Record<string, unknown> = {}
    if ('paused' in body) {
      if (typeof body.paused !== 'boolean') return context.json({ error: 'Invalid paused' }, 400)
      changes.paused = body.paused
    }
    for (const [name, [min, max]] of Object.entries(SETTING_LIMITS)) {
      if (!(name in body)) continue
      const value = body[name]
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
        return context.json({ error: `Invalid ${name}: ${min}-${max}` }, 400)
      changes[name] = value
    }
    await saveSettings(db, changes)
    // Jobs already there take the new interval.
    if (typeof changes.followMinutes === 'number') await setSourceInterval(db, ['follow'], changes.followMinutes)
    if (typeof changes.indexMinutes === 'number') await setSourceInterval(db, ['seed', 'discovered'], changes.indexMinutes)
    return context.json({ ok: true, settings: await currentSettings(db) })
  })

  return routes
}
