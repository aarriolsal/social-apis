// The background worker: brings followed items and the Telegram index up to date, without
// anyone opening them. Runs where JOBS_WORKER=1 (one gateway is enough; two would share the
// work: a job is never taken twice).
//
// For each due job it asks this same gateway for the paths the network gives in its
// `refresh` (see defineApi), so what comes back is kept like any other answer.

import {
  addTarget,
  claimDue,
  finishTarget,
  indexSize,
  syncFollowTargets,
  telegramCandidates,
  type Database,
  type Target,
} from '@social-apis/db'
import type { NetworkApi } from '@social-apis/core/server'

const minutes = (name: string, fallback: number) => Number(process.env[name]) || fallback

export const SETTINGS = {
  enabled: process.env.JOBS_WORKER === '1',
  followMinutes: minutes('FOLLOW_REFRESH_MINUTES', 120),
  indexMinutes: minutes('INDEX_REFRESH_MINUTES', 180),
  telegramIndexMax: minutes('TELEGRAM_INDEX_MAX', 500),
  telegramMinSubscribers: minutes('TELEGRAM_INDEX_MIN_SUBSCRIBERS', 1000),
  // Between two requests to the same network.
  paceMs: minutes('JOBS_PACE_MS', 3000),
}

const TICK_MS = 30_000
// Jobs taken per tick (spread over the networks, each network one at a time).
const BATCH = 8
// Pages of an index's history read per run (then the next run comes soon).
const BACKFILL_PER_RUN = 3
const DISCOVER_PER_RUN = 10

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type Fetched = { status: number; body: unknown }

export const startWorker = ({ apis, port, database }: { apis: NetworkApi[]; port: number; database: () => Database | null }) => {
  if (!SETTINGS.enabled) return
  const base = `http://127.0.0.1:${port}`
  const byId = new Map(apis.map((api) => [api.id, api]))
  const refreshable = Object.fromEntries(apis.map((api) => [api.id, Object.keys(api.refresh)]).filter(([, kinds]) => kinds.length))

  const get = async (path: string): Promise<Fetched> => {
    const response = await fetch(base + path, { signal: AbortSignal.timeout(120_000) })
    return { status: response.status, body: await response.json().catch(() => null) }
  }

  // A found Telegram channel enters the index only if it's a public channel with a web
  // preview and enough subscribers.
  const check = async (db: Database, target: Target) => {
    const card = await get(`/api/telegram/users/${encodeURIComponent(target.key)}`)
    const data = card.body as { type?: string; has_preview?: boolean; subscribers?: number | null } | null
    if (card.status === 404) return finishTarget(db, target.id, { ok: true, state: 'rejected', note: 'No existe' })
    if (card.status !== 200 || !data) return finishTarget(db, target.id, { ok: false, error: `HTTP ${card.status}` })
    const reason =
      data.type !== 'channel'
        ? `Es ${data.type === 'group' ? 'un grupo' : data.type === 'bot' ? 'un bot' : 'una persona'}`
        : !data.has_preview
          ? 'Sin vista pública'
          : (data.subscribers ?? 0) < SETTINGS.telegramMinSubscribers
            ? `Menos de ${SETTINGS.telegramMinSubscribers} suscriptores`
            : null
    return finishTarget(db, target.id, {
      ok: true,
      state: reason ? 'rejected' : 'active',
      note: reason,
      size: data.subscribers ?? null,
      delayMinutes: reason ? undefined : 0,
    })
  }

  const discover = async (db: Database, target: Target) => {
    const room = SETTINGS.telegramIndexMax - (await indexSize(db, 'telegram'))
    if (room <= 0) return
    for (const candidate of await telegramCandidates(db, target.key, Math.min(room, DISCOVER_PER_RUN))) {
      await addTarget(db, {
        network: 'telegram',
        kind: 'profile',
        key: candidate.username,
        source: 'discovered',
        state: 'pending',
        intervalMinutes: SETTINGS.indexMinutes,
        note: `Mencionado por @${target.key}`,
      })
    }
  }

  const run = async (db: Database, target: Target) => {
    const api = byId.get(target.network)
    const paths = api?.refresh[target.kind]?.(target.key)
    if (!api || !paths) return finishTarget(db, target.id, { ok: true, state: 'paused', note: 'La red ya no lo refresca' })
    if (target.state === 'pending') return check(db, target)

    let size: number | null = null
    for (const [index, path] of paths.entries()) {
      if (index) await sleep(SETTINGS.paceMs)
      const answer = await get(`/api/${target.network}${path}`)
      // The first path is the item itself: without it there's nothing to keep up to date.
      if (answer.status === 404 && index === 0) return finishTarget(db, target.id, { ok: false, error: 'No encontrado' })
      if (answer.status >= 500 || (answer.status >= 400 && answer.status !== 404))
        return finishTarget(db, target.id, { ok: false, error: `HTTP ${answer.status} en ${path}` })
      const body = answer.body as { subscribers?: number; followers?: number; follower_count?: number } | null
      if (index === 0) size = body?.subscribers ?? body?.followers ?? body?.follower_count ?? null
    }

    // An index's channel: its history, a few pages a run, and the channels it mentions.
    const backfill = target.source !== 'follow' ? api.backfill[target.kind] : undefined
    let cursor = target.cursor
    if (backfill && (cursor.pages ?? 0) < backfill.pages) {
      for (let page = 0; page < BACKFILL_PER_RUN && (cursor.pages ?? 0) < backfill.pages; page++) {
        await sleep(SETTINGS.paceMs)
        const answer = await get(`/api/${target.network}${backfill.path(target.key, cursor.before ?? null)}`)
        if (answer.status !== 200) break
        const next = backfill.next(answer.body)
        cursor = { before: next, pages: next ? (cursor.pages ?? 0) + 1 : backfill.pages }
      }
    }
    if (target.network === 'telegram' && target.source !== 'follow') await discover(db, target)
    const reading = backfill ? (cursor.pages ?? 0) < backfill.pages : false
    return finishTarget(db, target.id, { ok: true, size, cursor, delayMinutes: reading ? 5 : undefined })
  }

  let busy = false
  const tick = async () => {
    const db = database()
    if (!db || busy) return
    busy = true
    try {
      // Cheap (one query): what was just followed is picked up within a tick.
      await syncFollowTargets(db, refreshable, SETTINGS.followMinutes)
      const due = await claimDue(db, BATCH, Object.keys(refreshable))
      // Networks in parallel; within one, one job at a time, paced.
      const groups = Map.groupBy(due, (target) => target.network)
      await Promise.all(
        [...groups.values()].map(async (targets) => {
          for (const [index, target] of targets.entries()) {
            if (index) await sleep(SETTINGS.paceMs)
            await run(db, target).catch((error: unknown) =>
              finishTarget(db, target.id, { ok: false, error: error instanceof Error ? error.message : String(error) }),
            )
          }
        }),
      )
    } catch (error) {
      console.error('Background jobs:', error instanceof Error ? error.message : error)
    } finally {
      busy = false
    }
  }
  console.log(`Background jobs on: follows every ${SETTINGS.followMinutes} min, Telegram index up to ${SETTINGS.telegramIndexMax} channels`)
  setInterval(() => void tick(), TICK_MS)
  setTimeout(() => void tick(), 5_000)
}
