// The background worker: brings followed items, the indexes and the collections set
// up by hand up to date, without anyone opening them. Runs where JOBS_WORKER=1 (one gateway
// is enough; two would share the work: a job is never taken twice).
//
// For each due job it asks this same gateway for the paths the network gives in its
// `refresh` or `collect` (see defineApi), so what comes back is kept like any other answer.
// Then it checks a few posts that followed profiles' lists stopped showing (deleted?).

import { entriesOf } from '@social-apis/core'
import {
  addTarget,
  claimDue,
  finishTarget,
  goneCandidates,
  indexSize,
  markChecked,
  pruneRuns,
  readSettings,
  recordRun,
  saveSettings,
  syncFollowTargets,
  indexCandidates,
  type Database,
  type Target,
} from '@social-apis/db'
import type { Backfill, NetworkApi } from '@social-apis/core/server'
import { errorMessage, log as rootLog } from '@social-apis/runtime'
import { loadAppConfig } from './appConfig'
import { config } from './config'
import { isBody } from '@social-apis/core/server'

// How big an item is, as its page says it (subscribers of a channel, followers of a profile).
const sizeOf = (body: unknown) => {
  if (!isBody(body)) return null
  return [body.subscribers, body.followers, body.follower_count].find((value) => typeof value === 'number') ?? null
}

const log = rootLog.child({ component: 'jobs' })

// Requests to one network are never closer than this, whatever the settings say.
export const MIN_PACE_MS = config.jobs.paceMs

export type JobSettings = {
  // Whether some gateway does the jobs (JOBS_WORKER=1 there): it leaves a sign in the
  // database at each round, so any instance can tell (can't be changed from the web).
  enabled: boolean
  // The last sign of it.
  workerSeen: string | null
  // Everything on hold (from the web).
  paused: boolean
  followMinutes: number
  indexMinutes: number
  // Items an index keeps at most, and the size (subscribers, followers…) one needs to enter.
  indexMax: number
  indexMinSize: number
  // Between two requests to the same network.
  paceMs: number
}

// From the environment; the web's changes (job_settings) go on top.
export const DEFAULT_SETTINGS: JobSettings = {
  enabled: config.jobs.worker,
  workerSeen: null,
  paused: false,
  followMinutes: config.jobs.followMinutes,
  indexMinutes: config.jobs.indexMinutes,
  indexMax: config.jobs.indexMax,
  indexMinSize: config.jobs.indexMinSize,
  paceMs: MIN_PACE_MS,
}

// What can be changed from the web, and within what.
export const SETTING_LIMITS = {
  followMinutes: [30, 24 * 60],
  indexMinutes: [30, 7 * 24 * 60],
  indexMax: [0, 5000],
  indexMinSize: [0, 10_000_000],
  paceMs: [MIN_PACE_MS, 60_000],
} as const satisfies Partial<Record<keyof JobSettings, readonly [number, number]>>

const WORKER_SILENCE_MS = 2 * 60_000

export const currentSettings = async (db: Database | null): Promise<JobSettings> => {
  const read: unknown = db ? await readSettings(db).catch(() => ({})) : {}
  const saved = isBody(read) ? read : {}
  const settings = { ...DEFAULT_SETTINGS }
  if (typeof saved.paused === 'boolean') settings.paused = saved.paused
  const seen = saved.workerSeen
  if (typeof seen === 'string') {
    settings.workerSeen = seen
    // A round is every 30 s: two minutes without one, and nobody is doing them.
    if (Date.now() - new Date(seen).getTime() < WORKER_SILENCE_MS) settings.enabled = true
  }
  for (const [name, [min, max]] of entriesOf(SETTING_LIMITS)) {
    const value = (saved as Record<string, unknown>)[name]
    if (typeof value === 'number' && Number.isFinite(value)) settings[name] = Math.min(max, Math.max(min, Math.round(value)))
  }
  return settings
}

const TICK_MS = 30_000
// Jobs taken per tick (spread over the networks, each network one at a time).
const BATCH = 8
// Pages of an index's history read per run (then the next run comes soon).
const BACKFILL_PER_RUN = 3
// Posts checked each round to tell whether they were deleted (each one a request).
const GONE_PER_ROUND = 4
const DISCOVER_PER_RUN = 10
// The activity page keeps this much.
export const RUNS_KEPT_DAYS = 30

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Fetched = { status: number; body: unknown }
type Outcome = { ok: boolean; error?: string; posts: number }

// Posts in an answer, whatever the network calls its list.
const POST_LISTS = ['posts', 'videos', 'threads', 'reels', 'replies']
const countPosts = (body: unknown) => {
  if (!isBody(body)) return 0
  return POST_LISTS.reduce((sum, name) => {
    const list = body[name]
    return sum + (Array.isArray(list) ? list.length : 0)
  }, 0)
}

// The paths a job asks for: a network's collector (with its values) or an item's refresh.
export const jobPaths = (api: NetworkApi | undefined, target: Target) => {
  if (!api) return null
  if (target.source === 'schedule' && api.collect[target.kind]) return api.collect[target.kind].paths(target.params)
  return api.refresh[target.kind]?.(target.key) ?? null
}

// What every job needs: the networks, a way to ask the gateway, and the settings of this round.
type Jobs = { byId: Map<string, NetworkApi>; get: (path: string) => Promise<Fetched>; settings: () => JobSettings }

const finish = async (db: Database, target: Target, outcome: Outcome, change: Parameters<typeof finishTarget>[2]) => {
  await finishTarget(db, target.id, change)
  return outcome
}

// A found item enters its network's index only if the network accepts it (its `index.accept`).
const checkCandidate = async (
  jobs: Jobs,
  db: Database,
  { api, target, path }: { api: NetworkApi; target: Target; path: string },
): Promise<Outcome> => {
  const card = await jobs.get(`/api/${target.network}${path}`)
  if (card.status === 404) return finish(db, target, { ok: true, posts: 0 }, { ok: true, state: 'rejected', note: 'not_found' })
  if (card.status !== 200 || !card.body || !api.index)
    return finish(db, target, { ok: false, error: `HTTP ${card.status}`, posts: 0 }, { ok: false, error: `HTTP ${card.status}` })
  const { size, reason } = api.index.accept(card.body, jobs.settings().indexMinSize)
  return finish(
    db,
    target,
    { ok: true, posts: 0 },
    { ok: true, state: reason ? 'rejected' : 'active', note: reason, size, delayMinutes: reason ? undefined : 0 },
  )
}

// The items of the same index its posts mention or link to, while there's room.
const discover = async (jobs: Jobs, db: Database, api: NetworkApi, target: Target) => {
  const index = api.index
  if (!index || target.kind !== index.kind) return
  const settings = jobs.settings()
  const room = settings.indexMax - (await indexSize(db, api.id))
  if (room <= 0) return
  const found = await indexCandidates(db, {
    network: api.id,
    kind: index.kind,
    author: target.key,
    key: index.key,
    links: index.links,
    limit: Math.min(room, DISCOVER_PER_RUN),
  })
  for (const candidate of found) {
    await addTarget(db, {
      network: api.id,
      kind: index.kind,
      key: candidate.username,
      source: 'discovered',
      state: 'pending',
      intervalMinutes: settings.indexMinutes,
      note: `mentioned_by:${target.key}`,
    })
  }
}

// Each of the job's paths, paced. The first is the item itself: without it there's nothing to
// keep up to date.
const readPaths = async (jobs: Jobs, target: Target, paths: string[]) => {
  let size: number | null = null
  let posts = 0
  for (const [index, path] of paths.entries()) {
    if (index) await sleep(jobs.settings().paceMs)
    const answer = await jobs.get(`/api/${target.network}${path}`)
    if (answer.status === 404 && index === 0) return { error: 'No encontrado', posts }
    if (answer.status >= 500 || (answer.status >= 400 && answer.status !== 404)) return { error: `HTTP ${answer.status} en ${path}`, posts }
    posts += countPosts(answer.body)
    if (index === 0) size = sizeOf(answer.body)
  }
  return { size, posts }
}

// An index's channel: its history, a few pages a run, from where the last run left it.
const readHistory = async (jobs: Jobs, target: Target, backfill: Backfill) => {
  let cursor = target.cursor
  let posts = 0
  for (let page = 0; page < BACKFILL_PER_RUN && (cursor.pages ?? 0) < backfill.pages; page++) {
    await sleep(jobs.settings().paceMs)
    const answer = await jobs.get(`/api/${target.network}${backfill.path(target.key, cursor.before ?? null)}`)
    if (answer.status !== 200) break
    posts += countPosts(answer.body)
    const next = backfill.next(answer.body)
    cursor = { before: next, pages: next ? (cursor.pages ?? 0) + 1 : backfill.pages }
  }
  return { cursor, posts, reading: (cursor.pages ?? 0) < backfill.pages }
}

const runJob = async (jobs: Jobs, db: Database, target: Target): Promise<Outcome> => {
  const api = jobs.byId.get(target.network)
  const paths = jobPaths(api, target)
  if (!api || !paths) return finish(db, target, { ok: true, posts: 0 }, { ok: true, state: 'paused', note: 'not_refreshed' })
  if (target.state === 'pending') return checkCandidate(jobs, db, { api, target, path: paths[0] })
  const read = await readPaths(jobs, target, paths)
  if ('error' in read) return finish(db, target, { ok: false, error: read.error, posts: read.posts }, { ok: false, error: read.error })
  const indexed = target.source === 'seed' || target.source === 'discovered'
  const backfill = indexed ? api.backfill[target.kind] : undefined
  const history = backfill ? await readHistory(jobs, target, backfill) : { cursor: target.cursor, posts: 0, reading: false }
  if (indexed) await discover(jobs, db, api, target)
  const posts = read.posts + history.posts
  return finish(
    db,
    target,
    { ok: true, posts },
    { ok: true, size: read.size, cursor: history.cursor, delayMinutes: history.reading ? 5 : undefined },
  )
}

// Posts that followed profiles' lists stopped showing: is their own page still there?
// One request each, paced like any other of that network.
const checkGone = async (jobs: Jobs, db: Database) => {
  const disabled = (await loadAppConfig(db)).disabled_networks
  const checkable = [...jobs.byId.values()].filter((api) => api.postPath && !disabled.includes(api.id)).map((api) => api.id)
  const candidates = await goneCandidates(db, checkable, GONE_PER_ROUND)
  await Promise.all(
    [...Map.groupBy(candidates, (post) => post.network).values()].map(async (posts) => {
      for (const post of posts) {
        const path = jobs.byId.get(post.network)?.postPath?.({ id: post.externalId, url: post.url })
        if (!path) continue
        // After the round's jobs too: never faster than the pace with a network.
        await sleep(jobs.settings().paceMs)
        const answer = await jobs.get(`/api/${post.network}${path}`)
        // Only a «not found» counts: an error says nothing about the post.
        if (answer.status === 404) await markChecked(db, post.id, false)
        else if (answer.status < 400) await markChecked(db, post.id, true)
      }
    }),
  )
}

// One network's due jobs, one at a time, paced; each one's run recorded.
const runNetwork = async (jobs: Jobs, db: Database, targets: Target[]) => {
  for (const [index, target] of targets.entries()) {
    if (index) await sleep(jobs.settings().paceMs)
    const startedAt = new Date()
    const outcome = await runJob(jobs, db, target).catch(async (error: unknown): Promise<Outcome> => {
      const message = errorMessage(error)
      await finishTarget(db, target.id, { ok: false, error: message })
      return { ok: false, error: message, posts: 0 }
    })
    await recordRun(db, { target, startedAt, ...outcome }).catch((error: unknown) => log.error('Could not record a run', { error }))
  }
}

export const startWorker = ({
  apis,
  fetch,
  database,
}: {
  apis: NetworkApi[]
  // A path of the gateway's API, answered inside the process (given up after 2 minutes).
  fetch: (path: string) => Promise<Response>
  database: () => Database | null
}) => {
  if (!DEFAULT_SETTINGS.enabled) return
  const byId = new Map(apis.map((api) => [api.id, api]))
  const refreshable = Object.fromEntries(apis.map((api) => [api.id, Object.keys(api.refresh)]).filter(([, kinds]) => kinds.length))
  const networks = apis.filter((api) => Object.keys(api.refresh).length || Object.keys(api.collect).length).map((api) => api.id)
  let settings = DEFAULT_SETTINGS

  const jobs: Jobs = {
    byId,
    get: async (path) => {
      const response = await fetch(path)
      return { status: response.status, body: await response.json().catch(() => null) }
    },
    settings: () => settings,
  }

  let busy = false
  let lastPrune = 0
  const tick = async () => {
    const db = database()
    if (!db || busy) return
    busy = true
    try {
      await saveSettings(db, { workerSeen: new Date().toISOString() })
      settings = await currentSettings(db)
      if (Date.now() - lastPrune > 60 * 60_000) {
        lastPrune = Date.now()
        await pruneRuns(db, RUNS_KEPT_DAYS)
      }
      if (settings.paused) return
      // Cheap (one query): what was just followed is picked up within a tick.
      await syncFollowTargets(db, refreshable, settings.followMinutes)
      // Not the networks an administrator turned off.
      const disabled = (await loadAppConfig(db)).disabled_networks
      const due = await claimDue(
        db,
        BATCH,
        networks.filter((id) => !disabled.includes(id)),
      )
      // Networks in parallel; within one, one job at a time, paced.
      await Promise.all([...Map.groupBy(due, (target) => target.network).values()].map((targets) => runNetwork(jobs, db, targets)))
      await checkGone(jobs, db)
    } catch (error) {
      log.error('Round failed', { error })
    } finally {
      busy = false
    }
  }
  log.info('Background jobs on (settings can change from the web)', { follow_minutes: DEFAULT_SETTINGS.followMinutes })
  setInterval(() => void tick(), TICK_MS)
  setTimeout(() => void tick(), 5_000)
}
