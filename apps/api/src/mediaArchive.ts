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
  savedMediaKeys,
  setAppSetting,
  type Database,
  type MediaCandidate,
} from '@social-apis/db'
import type { NetworkApi } from '@social-apis/core/server'
import type { Storage } from '@social-apis/storage'
import { fetchMedia, mediaUrlCheck } from './mediaFetch'
import { serveCopy } from './mediaServing'
import { MEDIA_SETTING, readMediaSettings, type MediaSettings } from './mediaSettings'
import { currentSettings } from './worker'
import { errorMessage, log } from '@social-apis/runtime'

const MB = 1024 * 1024
const TICK_MS = 30_000
// Addresses taken each round, at most, for each network.
const PER_NETWORK = 10

export const urlHash = (url: string) => createHash('sha256').update(url, 'utf8').digest('hex')

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type ArchiveStorage = Pick<Storage, 'uploadVerified' | 'remove' | 'stream' | 'streamRange'>
type Copier = { storage: ArchiveStorage | null; fetcher: typeof fetchMedia; checks: Map<string, ReturnType<typeof mediaUrlCheck>> }
type Copied = 'saved' | 'failed' | 'skipped'

// Why an answer isn't kept before reading it (not a photo or video, or says it's too big).
const refusedAnswer = (response: Response, maxBytes: number) => {
  const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!/^(image|video)\//.test(type)) return { type, note: `type:${type || 'none'}`.slice(0, 100) }
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes) return { type, note: 'too_big' }
  return { type, note: null }
}

// Its body into the file, counted as it comes: a server that doesn't say the size can't fill
// the disk either. The file is gone unless it's all there.
const download = async (
  response: Response,
  path: string,
  maxBytes: number,
): Promise<{ bytes: number } | { state: Copied; note: string }> => {
  const writer = Bun.file(path).writer()
  let bytes = 0
  try {
    for await (const chunk of response.body ?? []) {
      bytes += chunk.byteLength
      if (bytes > maxBytes) break
      await writer.write(chunk)
    }
  } catch (error) {
    await writer.end()
    await rm(path, { force: true })
    return { state: 'failed', note: errorMessage(error).slice(0, 200) }
  }
  await writer.end()
  if (bytes > maxBytes) await response.body?.cancel().catch(() => {})
  if (bytes > maxBytes || bytes === 0) await rm(path, { force: true })
  if (bytes > maxBytes) return { state: 'skipped', note: 'too_big' }
  return bytes === 0 ? { state: 'failed', note: 'empty' } : { bytes }
}

// Downloads one address into a file of its own and uploads it checked; what happened is
// written down either way.
const copyOne = async (
  { storage, fetcher, checks }: Copier,
  db: Database,
  { dir, candidate, settings }: { dir: string; candidate: MediaCandidate; settings: MediaSettings },
): Promise<Copied> => {
  // Only reached from a round, which needs the storage; checked here so nothing is fetched for nothing.
  if (!storage) throw new Error('Media copies need the storage')
  const record = async (state: 'failed' | 'skipped', note: string) => {
    await recordMediaCopy(db, { url_hash: candidate.url_hash, network: candidate.network, url: candidate.url, state, note })
    return state
  }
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
  const { response } = fetched
  const { type, note } = refusedAnswer(response, maxBytes)
  if (note) {
    await response.body?.cancel()
    return record('skipped', note)
  }
  const path = join(dir, candidate.url_hash)
  const downloaded = await download(response, path, maxBytes)
  if ('state' in downloaded) return record(downloaded.state === 'skipped' ? 'skipped' : 'failed', downloaded.note)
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
    bytes: downloaded.bytes,
    content_type: type,
  })
  return 'saved'
}

// The oldest copies go until everything fits in the room allowed.
const makeRoom = async (storage: ArchiveStorage | null, db: Database, settings: MediaSettings) => {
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

// Every copy, page by page, and the list of what couldn't be copied (so it's tried again).
const emptyCopies = async (storage: ArchiveStorage, db: Database) => {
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
  return removed
}

// Each network's addresses on its own, at its pace, in a folder of the round's. One network's
// failure (the storage down) stops the others too, at their next file.
const copyAll = async (
  copier: Copier,
  db: Database,
  { lists, settings, wait }: { lists: MediaCandidate[][]; settings: MediaSettings; wait: number },
) => {
  const dir = await mkdtemp(join(tmpdir(), 'social-apis-media-'))
  let copied = 0
  let saved = false
  let stopped: unknown = null
  try {
    await Promise.all(
      lists.map(async (list) => {
        for (const [index, candidate] of list.entries()) {
          if (stopped) return
          if (index) await sleep(wait)
          try {
            if ((await copyOne(copier, db, { dir, candidate, settings })) === 'saved') saved = true
            copied++
          } catch (error) {
            stopped ??= error
          }
        }
      }),
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  if (stopped) throw stopped
  return { copied, saved }
}

export const createMediaArchive = ({
  apis,
  storage,
  database,
  fetcher = fetchMedia,
  pace,
}: {
  apis: NetworkApi[]
  storage: ArchiveStorage | null
  database: () => Database | null
  // How a file is fetched, and the wait between two of a network (tests change them).
  fetcher?: typeof fetchMedia
  pace?: number
}) => {
  const ids = apis.map((api) => api.id)
  const checks = new Map(apis.map((api) => [api.id, mediaUrlCheck(api.mediaHosts)]))
  let hasCopies: { value: boolean; at: number } = { value: false, at: 0 }
  const copier: Copier = { storage, fetcher, checks }

  const settingsOf = async (db: Database) => readMediaSettings((await appSettingsOf(db))[MEDIA_SETTING], ids)

  const save = async (db: Database, change: Partial<MediaSettings>, userId: string | null) => {
    const next = { ...(await settingsOf(db)), ...change }
    await setAppSetting(db, MEDIA_SETTING, next, userId)
    return next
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
    const { copied, saved } = await copyAll(copier, db, { lists: [...byNetwork.values()], settings, wait: pace ?? jobs.paceMs })
    if (saved) hasCopies = { value: true, at: Date.now() }
    await makeRoom(storage, db, settings)
    return { copied }
  }

  return {
    available: () => Boolean(storage),
    settings: settingsOf,
    save,
    round,
    usage: (db: Database) => mediaUsage(db),
    // The copy of an address (null: none), a part of it if the browser asks for one.
    serve: async (db: Database, url: string, range: string | undefined) => (storage ? serveCopy(storage, db, urlHash(url), range) : null),
    // Every copy and the list of them (what couldn't be copied too, so it's tried again).
    empty: async (db: Database) => {
      if (!storage) return { removed: 0 }
      const removed = await emptyCopies(storage, db)
      hasCopies = { value: false, at: 0 }
      return { removed }
    },

    // Whether there may be copies to ask for (the web only asks then): on, or some saved.
    offered: async (db: Database | null) => {
      if (!db || !storage) return false
      if (Date.now() - hasCopies.at > 60_000) {
        const [settings, usage] = await Promise.all([settingsOf(db), mediaUsage(db)])
        hasCopies = { value: settings.enabled || usage.saved > 0, at: Date.now() }
      }
      return hasCopies.value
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
