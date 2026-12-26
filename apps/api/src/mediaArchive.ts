// Copies of the archive's photos and videos in the storage (the `media` bucket), turned off
// until an administrator turns it on (Administración → Base de datos). The worker (where
// JOBS_WORKER=1) takes the addresses of what was kept that have no copy yet, the most recently
// seen first, downloads each from its network's media servers (never faster than the jobs'
// pace for each network), checks it's a picture or video within the size allowed, uploads it
// checked and writes it down (media_copies). When the space allowed is full the oldest copies
// go. /api/media?url= serves the copy of an address, which the web asks for when the network's
// link stopped working.

import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  appSettingsOf,
  forgetMediaCopies,
  forgetUnsavedMedia,
  mediaCandidates,
  mediaUsage,
  oldestMediaCopies,
  recordMediaCopy,
  savedMediaCopy,
  savedMediaKeys,
  setAppSetting,
  type Database,
  type MediaCandidate,
} from '@social-apis/db'
import type { NetworkApi } from '@social-apis/core/server'
import type { Storage } from '@social-apis/storage'
import { fetchMedia, mediaUrlCheck } from './mediaFetch'
import { currentSettings } from './worker'
import { errorMessage, log } from '@social-apis/runtime'
import { isBody } from '@social-apis/core/server'

export const MEDIA_SETTING = 'media_archive'

export type MediaSettings = {
  enabled: boolean
  // The networks whose media are copied; null: all of them (also ones added later).
  networks: string[] | null
  // The videos themselves too (their covers always): they take much more room.
  videos: boolean
  // Room for all the copies, and the most one file may take (MiB: 1024 × 1024 bytes).
  max_total_mb: number
  max_file_mb: number
}

export const MEDIA_DEFAULTS: MediaSettings = { enabled: false, networks: null, videos: false, max_total_mb: 5120, max_file_mb: 20 }
export const MEDIA_LIMITS = { max_total_mb: [100, 1_000_000], max_file_mb: [1, 500] } as const

const MB = 1024 * 1024
const TICK_MS = 30_000
// Addresses taken each round, at most, for each network.
const PER_NETWORK = 10

export const urlHash = (url: string) => createHash('sha256').update(url, 'utf8').digest('hex')

// What was saved, checked field by field (what's wrong falls back to the default).
export const readMediaSettings = (saved: unknown, networks: string[]): MediaSettings => {
  const value = isBody(saved) ? saved : {}
  const settings = { ...MEDIA_DEFAULTS }
  if (typeof value.enabled === 'boolean') settings.enabled = value.enabled
  if (typeof value.videos === 'boolean') settings.videos = value.videos
  if (Array.isArray(value.networks))
    settings.networks = value.networks.filter((id): id is string => typeof id === 'string' && networks.includes(id))
  for (const [name, [min, max]] of Object.entries(MEDIA_LIMITS) as [keyof typeof MEDIA_LIMITS, readonly [number, number]][]) {
    const number = value[name]
    if (typeof number === 'number' && Number.isFinite(number)) settings[name] = Math.min(max, Math.max(min, Math.round(number)))
  }
  return settings
}

// A change from the administration: only known fields, of the right kind and within limits.
export const parseMediaChange = (body: unknown, networks: string[]): Partial<MediaSettings> | string => {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'Give the settings to change'
  const change: Partial<MediaSettings> = {}
  for (const [name, value] of Object.entries(body)) {
    if (name === 'enabled' || name === 'videos') {
      if (typeof value !== 'boolean') return `${name}: true or false`
      change[name] = value
    } else if (name === 'networks') {
      if (value === null) change.networks = null
      else if (Array.isArray(value) && value.every((id): id is string => typeof id === 'string' && networks.includes(id)))
        change.networks = [...new Set(value)]
      else return `networks: null (all) or some of ${networks.join(', ')}`
    } else if (name === 'max_total_mb' || name === 'max_file_mb') {
      const [min, max] = MEDIA_LIMITS[name]
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) return `${name}: ${min}-${max}`
      change[name] = value
    } else return `Unknown setting: ${name}`
  }
  return change
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// A part of a file the browser asks for (`Range: bytes=a-b`, one range), or null for all of it.
export const byteRange = (header: string | undefined, size: number) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!match || (!match[1] && !match[2]) || size <= 0) return null
  let start: number
  let end: number
  if (!match[1]) {
    start = Math.max(0, size - Number(match[2]))
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  }
  return start <= end && start < size ? { start, end } : 'unsatisfiable'
}

// A file's stream, once its first bytes came: if the storage doesn't answer it fails here (a
// clean 503) and not halfway through the answer.
export const startedStream = async (stream: ReadableStream<Uint8Array>) => {
  const reader = stream.getReader()
  const first = await reader.read()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (first.done) controller.close()
      else controller.enqueue(first.value)
    },
    async pull(controller) {
      const next = await reader.read()
      if (next.done) controller.close()
      else controller.enqueue(next.value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
}

export const createMediaArchive = ({
  apis,
  storage,
  database,
  fetcher = fetchMedia,
  pace,
}: {
  apis: NetworkApi[]
  storage: Pick<Storage, 'uploadVerified' | 'remove' | 'stream' | 'streamRange'> | null
  database: () => Database | null
  // How a file is fetched, and the wait between two of a network (tests change them).
  fetcher?: typeof fetchMedia
  pace?: number
}) => {
  const ids = apis.map((api) => api.id)
  const checks = new Map(apis.map((api) => [api.id, mediaUrlCheck(api.mediaHosts)]))
  let hasCopies: { value: boolean; at: number } = { value: false, at: 0 }

  const settingsOf = async (db: Database) => readMediaSettings((await appSettingsOf(db))[MEDIA_SETTING], ids)

  const save = async (db: Database, change: Partial<MediaSettings>, userId: string | null) => {
    const next = { ...(await settingsOf(db)), ...change }
    await setAppSetting(db, MEDIA_SETTING, next, userId)
    return next
  }

  // Downloads one address into a file of its own and uploads it checked; what happened is
  // written down either way.
  const copy = async (db: Database, dir: string, candidate: MediaCandidate, settings: MediaSettings) => {
    // Only reached from a round, which needs the storage; checked here so nothing is fetched for nothing.
    if (!storage) throw new Error('Media copies need the storage')
    const record = (state: 'failed' | 'skipped', note: string) =>
      recordMediaCopy(db, { url_hash: candidate.url_hash, network: candidate.network, url: candidate.url, state, note })
    const allowed = checks.get(candidate.network)
    const url = allowed?.(candidate.url)
    if (!allowed || !url) return record('skipped', 'not_a_media_server')
    const maxBytes = settings.max_file_mb * MB
    const fetched = await fetcher(url, allowed, 60_000).catch((error: unknown) => ({
      ok: false as const,
      status: 0,
      error: errorMessage(error),
    }))
    if ('error' in fetched) return record('failed', fetched.error.slice(0, 200))
    const { response } = fetched as { response: Response }
    const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!/^(image|video)\//.test(type)) {
      await response.body?.cancel()
      return record('skipped', `type:${type || 'none'}`.slice(0, 100))
    }
    if (Number(response.headers.get('content-length') ?? 0) > maxBytes) {
      await response.body?.cancel()
      return record('skipped', 'too_big')
    }
    // Counted as it comes: a server that doesn't say the size can't fill the disk either.
    const path = join(dir, candidate.url_hash)
    const writer = Bun.file(path).writer()
    let bytes = 0
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        bytes += chunk.byteLength
        if (bytes > maxBytes) break
        await writer.write(chunk)
      }
    } catch (error) {
      await writer.end()
      await rm(path, { force: true })
      return record('failed', errorMessage(error).slice(0, 200))
    }
    await writer.end()
    if (bytes > maxBytes) {
      await response.body?.cancel().catch(() => {})
      await rm(path, { force: true })
      return record('skipped', 'too_big')
    }
    if (bytes === 0) {
      await rm(path, { force: true })
      return record('failed', 'empty')
    }
    const key = `${candidate.network}/${candidate.url_hash}`
    // The storage not answering isn't the address's fault: nothing written down, and the round
    // stops (it's tried again on the next one).
    try {
      await storage.uploadVerified(key, path)
    } finally {
      await rm(path, { force: true })
    }
    await recordMediaCopy(db, {
      url_hash: candidate.url_hash,
      network: candidate.network,
      url: candidate.url,
      state: 'saved',
      key,
      bytes,
      content_type: type,
    })
    hasCopies = { value: true, at: Date.now() }
  }

  // The oldest copies go until everything fits in the room allowed.
  const makeRoom = async (db: Database, settings: MediaSettings) => {
    if (!storage) return
    let { bytes } = await mediaUsage(db)
    const room = settings.max_total_mb * MB
    while (bytes > room) {
      const oldest = await oldestMediaCopies(db, 50)
      if (!oldest.length) break
      const gone: string[] = []
      for (const copy of oldest) {
        if (bytes <= room) break
        if (copy.key) await storage.remove(copy.key)
        gone.push(copy.urlHash)
        bytes -= copy.bytes
      }
      await forgetMediaCopies(db, gone)
    }
  }

  // One round: some addresses of each network, each network on its own and at its pace.
  const round = async (db: Database) => {
    const settings = await settingsOf(db)
    if (!settings.enabled) return { copied: 0 }
    const jobs = await currentSettings(db)
    if (jobs.paused) return { copied: 0 }
    // Each network's own: one with more recent posts doesn't leave the others waiting.
    const networks = settings.networks ?? ids
    const byNetwork = new Map(
      await Promise.all(
        networks.map(
          async (network) =>
            [network, await mediaCandidates(db, { networks: [network], videos: settings.videos, limit: PER_NETWORK })] as const,
        ),
      ),
    )
    const dir = await mkdtemp(join(tmpdir(), 'social-apis-media-'))
    let copied = 0
    try {
      // One network's failure (the storage down) stops the others too, at their next file.
      let stopped: unknown = null
      await Promise.all(
        [...byNetwork.values()].map(async (list) => {
          for (const [index, candidate] of list.entries()) {
            if (stopped) return
            if (index) await sleep(pace ?? jobs.paceMs)
            try {
              await copy(db, dir, candidate, settings)
              copied++
            } catch (error) {
              stopped ??= error
            }
          }
        }),
      )
      if (stopped) throw stopped
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
    await makeRoom(db, settings)
    return { copied }
  }

  return {
    available: () => Boolean(storage),
    settings: settingsOf,
    save,
    round,
    usage: (db: Database) => mediaUsage(db),

    // Whether there may be copies to ask for (the web only asks then): on, or some saved.
    offered: async (db: Database | null) => {
      if (!db || !storage) return false
      if (Date.now() - hasCopies.at > 60_000) {
        const [settings, usage] = await Promise.all([settingsOf(db), mediaUsage(db)])
        hasCopies = { value: settings.enabled || usage.saved > 0, at: Date.now() }
      }
      return hasCopies.value
    },

    // The copy of an address (null: none), a part of it if the browser asks for one.
    serve: async (db: Database, url: string, range: string | undefined) => {
      if (!storage) return null
      const copy = await savedMediaCopy(db, urlHash(url))
      if (!copy?.key) return null
      const headers = new Headers({
        'content-type': copy.contentType ?? 'application/octet-stream',
        'cache-control': 'private, max-age=86400',
        'accept-ranges': 'bytes',
      })
      const part = byteRange(range, copy.bytes)
      if (part === 'unsatisfiable') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${copy.bytes}` } })
      if (part) {
        headers.set('content-range', `bytes ${part.start}-${part.end}/${copy.bytes}`)
        headers.set('content-length', String(part.end - part.start + 1))
        return new Response(await startedStream(storage.streamRange(copy.key, part.start, part.end)), { status: 206, headers })
      }
      headers.set('content-length', String(copy.bytes))
      return new Response(await startedStream(storage.stream(copy.key)), { headers })
    },

    // Every copy and the list of them (what couldn't be copied too, so it's tried again).
    empty: async (db: Database) => {
      if (!storage) return { removed: 0 }
      let removed = 0
      for (;;) {
        const page = await savedMediaKeys(db, 200)
        if (!page.length) break
        for (const copy of page) if (copy.key) await storage.remove(copy.key)
        await forgetMediaCopies(
          db,
          page.map((copy) => copy.urlHash),
        )
        removed += page.length
      }
      await forgetUnsavedMedia(db)
      hasCopies = { value: false, at: 0 }
      return { removed }
    },

    // The worker's loop (where JOBS_WORKER=1): a round every 30 s, one at a time.
    start: () => {
      if (!storage) return
      let busy = false
      setInterval(() => {
        const db = database()
        if (busy || !db) return
        busy = true
        void round(db)
          .catch((error: unknown) => log.error('Media archive round failed', { error }))
          .finally(() => {
            busy = false
          })
      }, TICK_MS)
    },
  }
}

export type MediaArchive = ReturnType<typeof createMediaArchive>
