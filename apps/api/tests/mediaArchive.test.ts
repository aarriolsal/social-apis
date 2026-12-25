// The archive's copies. The pieces always; a whole round (what's copied, skipped, failed, the
// room, serving and emptying) against the test database with a storage in memory and the
// networks' servers faked: set TEST_DATABASE_URL (a database only for tests: it is emptied).
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import type { NetworkApi } from '@social-apis/core/server'
import { openDatabase, storeContent, type Database } from '@social-apis/db'
import { byteRange, createMediaArchive, MEDIA_DEFAULTS, parseMediaChange, readMediaSettings, urlHash } from '../src/mediaArchive'
import { mediaUrlCheck, type MediaFetch } from '../src/mediaFetch'

const NETWORKS = ['x', 'tiktok']

describe('the pieces', () => {
  test('settings: off by default; what was saved, checked and within limits', () => {
    expect(readMediaSettings(undefined, NETWORKS)).toEqual(MEDIA_DEFAULTS)
    expect(MEDIA_DEFAULTS.enabled).toBe(false)
    expect(
      readMediaSettings({ enabled: true, networks: ['x', 'gone'], max_total_mb: 1, max_file_mb: 10_000, videos: 'yes' }, NETWORKS),
    ).toEqual({ ...MEDIA_DEFAULTS, enabled: true, networks: ['x'], max_total_mb: 100, max_file_mb: 500 })
  })

  test('a change: only known fields, of their kind, within limits', () => {
    expect(parseMediaChange({ enabled: true, networks: ['x', 'x'], max_file_mb: 50 }, NETWORKS)).toEqual({
      enabled: true,
      networks: ['x'],
      max_file_mb: 50,
    })
    expect(parseMediaChange({ networks: null }, NETWORKS)).toEqual({ networks: null })
    expect(parseMediaChange({ networks: ['facebook'] }, NETWORKS)).toBeString()
    expect(parseMediaChange({ enabled: 'true' }, NETWORKS)).toBeString()
    expect(parseMediaChange({ max_total_mb: 10 }, NETWORKS)).toBeString()
    expect(parseMediaChange({ max_file_mb: 2.5 }, NETWORKS)).toBeString()
    expect(parseMediaChange({ path: '/etc' }, NETWORKS)).toBeString()
    expect(parseMediaChange([], NETWORKS)).toBeString()
  })

  test('the part of a file the browser asks for', () => {
    expect(byteRange(undefined, 100)).toBeNull()
    expect(byteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 })
    expect(byteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 })
    expect(byteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
    expect(byteRange('bytes=50-1000', 100)).toEqual({ start: 50, end: 99 })
    expect(byteRange('bytes=100-', 100)).toBe('unsatisfiable')
    expect(byteRange('bytes=0-1,5-6', 100)).toBeNull()
    expect(byteRange('items=0-1', 100)).toBeNull()
  })

  test('only the networks’ media servers, over https', () => {
    const check = mediaUrlCheck(['twimg.com'])
    expect(check('https://pbs.twimg.com/media/a.jpg')?.hostname).toBe('pbs.twimg.com')
    expect(check('https://twimg.com.evil.example/a.jpg')).toBeNull()
    expect(check('http://pbs.twimg.com/a.jpg')).toBeNull()
    expect(check('https://pbs.twimg.com:8443/a.jpg')).toBeNull()
    expect(check('https://169.254.169.254/latest')).toBeNull()
  })
})

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('a round, against the test database', () => {
  let db: Database
  let close: () => Promise<void>
  beforeAll(async () => {
    ;({ db, close } = await openDatabase(url))
    await db.execute(sql`TRUNCATE posts, profiles, media_copies, app_settings RESTART IDENTITY CASCADE`)
  })
  afterAll(() => close())

  const apis = [
    { id: 'x', mediaHosts: ['twimg.com'] },
    { id: 'tiktok', mediaHosts: ['tiktokcdn.com'] },
  ] as unknown as NetworkApi[]
  const MB = 1024 * 1024
  // The networks' servers: each address answers what its name says.
  const served: string[] = []
  const fetcher = async (target: URL): Promise<MediaFetch> => {
    served.push(target.toString())
    const name = target.pathname
    if (name.includes('gone')) return { ok: false, status: 403, error: 'HTTP 403' }
    if (name.includes('page')) return { ok: true, response: new Response('<html>', { headers: { 'content-type': 'text/html' } }) }
    // Big, and without saying its size: counted as it comes.
    if (name.includes('huge'))
      return { ok: true, response: new Response(new Uint8Array(3 * MB), { headers: { 'content-type': 'video/mp4' } }) }
    const size = name.includes('big') ? Math.round(0.6 * MB) : 1000
    const body = new Uint8Array(size).fill(name.length % 251)
    return { ok: true, response: new Response(body, { headers: { 'content-type': 'image/jpeg', 'content-length': String(size) } }) }
  }
  // A storage in memory.
  const objects = new Map<string, Uint8Array>()
  const storage = {
    uploadVerified: async (key: string, path: string) => {
      const bytes = new Uint8Array(await Bun.file(path).arrayBuffer())
      objects.set(key, bytes)
      return { bytes: bytes.length, sha256: '' }
    },
    remove: async (key: string) => void objects.delete(key),
    stream: (key: string) => new Response(objects.get(key)).body!,
    streamRange: (key: string, start: number, end: number) => new Response(objects.get(key)!.slice(start, end + 1)).body!,
  }
  const archive = createMediaArchive({ apis, storage: storage as never, database: () => db, fetcher: fetcher as never, pace: 0 })

  const post = (network: string, id: string, media: unknown[], seen: string) => ({
    network,
    externalId: id,
    path: `/${network}/post/${id}`,
    text: id,
    media,
    seen,
  })

  test('off: nothing; on: the newest first, covers yes, videos no, and what failed written down', async () => {
    await storeContent(db, {
      profiles: [{ network: 'x', username: 'nasa', avatarUrl: 'https://pbs.twimg.com/profile/nasa.jpg' }],
      posts: [
        post('x', '1', [{ type: 'image', url: 'https://pbs.twimg.com/media/new.jpg', thumbnailUrl: null }], ''),
        post('x', '2', [{ type: 'video', url: 'https://video.twimg.com/v.mp4', thumbnailUrl: 'https://pbs.twimg.com/cover.jpg' }], ''),
        post('x', '3', [{ type: 'image', url: 'https://pbs.twimg.com/media/gone.jpg', thumbnailUrl: null }], ''),
        post('x', '4', [{ type: 'image', url: 'https://pbs.twimg.com/media/page.jpg', thumbnailUrl: null }], ''),
        post('x', '5', [{ type: 'image', url: 'https://evil.example/a.jpg', thumbnailUrl: null }], ''),
        post('tiktok', '6', [{ type: 'image', url: 'https://p16.tiktokcdn.com/a.jpg', thumbnailUrl: null }], ''),
      ] as never,
    })
    // Post 1 seen last of all: it goes first.
    await db.execute(sql`UPDATE posts SET last_seen = now() - (external_id::int || ' minutes')::interval`)
    expect(await archive.round(db)).toEqual({ copied: 0 })
    expect(await archive.offered(db)).toBe(false)

    await archive.save(db, { enabled: true, networks: ['x'] }, null)
    await archive.round(db)
    expect(served[0]).toBe('https://pbs.twimg.com/media/new.jpg')
    // Not the video itself, not another network, not a server that isn't the network's.
    expect(served).not.toContain('https://video.twimg.com/v.mp4')
    expect(served.some((each) => each.includes('tiktokcdn'))).toBe(false)
    expect(served.some((each) => each.includes('evil'))).toBe(false)
    const states = Object.fromEntries(
      [...(await db.execute<{ url: string; state: string; note: string | null }>(sql`SELECT url, state, note FROM media_copies`))].map(
        (row) => [row.url, `${row.state}${row.note ? `:${row.note}` : ''}`],
      ),
    )
    expect(states).toEqual({
      'https://pbs.twimg.com/media/new.jpg': 'saved',
      'https://pbs.twimg.com/cover.jpg': 'saved',
      'https://pbs.twimg.com/profile/nasa.jpg': 'saved',
      'https://pbs.twimg.com/media/gone.jpg': 'failed:HTTP 403',
      'https://pbs.twimg.com/media/page.jpg': 'skipped:type:text/html',
      // Written down, never asked for: not one of the network's media servers.
      'https://evil.example/a.jpg': 'skipped:not_a_media_server',
    })
    expect(objects.size).toBe(3)
    // The same hash as the database makes.
    const [row] = await db.execute<{ hash: string }>(
      sql`SELECT encode(sha256(convert_to('https://pbs.twimg.com/media/new.jpg', 'UTF8')), 'hex') AS hash`,
    )
    expect(row.hash).toBe(urlHash('https://pbs.twimg.com/media/new.jpg'))

    // Again: what was saved or failed today isn't asked again.
    served.length = 0
    await archive.round(db)
    expect(served).toEqual([])
    expect(await archive.offered(db)).toBe(true)
    // Every network gets its turn, even when another has more (and newer) than a round takes.
    await storeContent(db, {
      posts: Array.from({ length: 25 }, (_, n) =>
        post('x', `n${n}`, [{ type: 'image', url: `https://pbs.twimg.com/media/n${n}.jpg`, thumbnailUrl: null }], ''),
      ) as never,
    })
    await archive.save(db, { networks: null }, null)
    await archive.round(db)
    expect(served).toContain('https://p16.tiktokcdn.com/a.jpg')
    expect(served.filter((each) => each.includes('twimg')).length).toBe(10)
    await db.execute(sql`DELETE FROM posts WHERE external_id ~ '^n[0-9]+$'`)
    const extra = await db.execute<{ key: string }>(sql`DELETE FROM media_copies WHERE url ~ '/media/n[0-9]+[.]jpg$' RETURNING key`)
    for (const row of extra) objects.delete(row.key)
  })

  test('the storage not answering: the round stops and nothing is written down for that address', async () => {
    await storeContent(db, {
      posts: [post('x', '10', [{ type: 'image', url: 'https://pbs.twimg.com/media/later.jpg', thumbnailUrl: null }], '')] as never,
    })
    const upload = storage.uploadVerified
    storage.uploadVerified = async () => {
      throw new Error('Storage: uploading failed (ConnectionRefused)')
    }
    await expect(archive.round(db)).rejects.toThrow('ConnectionRefused')
    storage.uploadVerified = upload
    const [row] = await db.execute<{ count: string }>(sql`SELECT count(*) AS count FROM media_copies WHERE url LIKE '%later%'`)
    expect(Number(row.count)).toBe(0)
    // Back: copied on the next round.
    await archive.round(db)
    expect(await archive.serve(db, 'https://pbs.twimg.com/media/later.jpg', undefined)).not.toBeNull()
  })

  test('served whole or a part; not one never saved', async () => {
    const whole = await archive.serve(db, 'https://pbs.twimg.com/media/new.jpg', undefined)
    expect(whole?.status).toBe(200)
    expect(whole?.headers.get('content-type')).toBe('image/jpeg')
    expect((await whole!.arrayBuffer()).byteLength).toBe(1000)
    const part = await archive.serve(db, 'https://pbs.twimg.com/media/new.jpg', 'bytes=10-19')
    expect([part?.status, part?.headers.get('content-range'), (await part!.arrayBuffer()).byteLength]).toEqual([
      206,
      'bytes 10-19/1000',
      10,
    ])
    expect(await archive.serve(db, 'https://pbs.twimg.com/media/gone.jpg', undefined)).toBeNull()
    // The storage not answering: it fails before answering anything.
    const stream = storage.stream
    storage.stream = () =>
      new ReadableStream({
        pull: () => {
          throw new Error('ConnectionRefused')
        },
      })
    await expect(archive.serve(db, 'https://pbs.twimg.com/media/new.jpg', undefined)).rejects.toThrow('ConnectionRefused')
    storage.stream = stream
    expect(await archive.serve(db, 'https://example.com/never', undefined)).toBeNull()
  })

  test('videos when asked, never bigger than allowed; the oldest go when there is no room', async () => {
    await storeContent(db, {
      posts: [
        post('x', '7', [{ type: 'video', url: 'https://video.twimg.com/huge.mp4', thumbnailUrl: null }], ''),
        post('x', '8', [{ type: 'image', url: 'https://pbs.twimg.com/big1.jpg', thumbnailUrl: null }], ''),
      ] as never,
    })
    await archive.save(db, { videos: true, max_file_mb: 1 }, null)
    await archive.round(db)
    const [huge] = await db.execute<{ state: string; note: string }>(sql`SELECT state, note FROM media_copies WHERE url LIKE '%huge%'`)
    expect([huge.state, huge.note]).toEqual(['skipped', 'too_big'])
    expect([...objects.keys()].some((key) => key.endsWith(urlHash('https://video.twimg.com/huge.mp4')))).toBe(false)
    // Room for 100 MB at least (the smallest allowed): fake it smaller by making the saved ones big.
    await db.execute(sql`UPDATE media_copies SET bytes = 60 * 1024 * 1024 WHERE state = 'saved'`)
    await db.execute(
      sql`UPDATE media_copies SET created_at = now() - interval '1 day' WHERE url = 'https://pbs.twimg.com/profile/nasa.jpg'`,
    )
    await archive.save(db, { max_total_mb: 100 }, null)
    await storeContent(db, {
      posts: [post('x', '9', [{ type: 'image', url: 'https://pbs.twimg.com/last.jpg', thumbnailUrl: null }], '')] as never,
    })
    await archive.round(db)
    const left = [...(await db.execute<{ url: string }>(sql`SELECT url FROM media_copies WHERE state = 'saved' ORDER BY url`))].map(
      (each) => each.url,
    )
    // At most one of 60 MB fits in 100 MB (and the new small one): the oldest went first.
    expect(left).not.toContain('https://pbs.twimg.com/profile/nasa.jpg')
    expect(left).toContain('https://pbs.twimg.com/last.jpg')
    const usage = await archive.usage(db)
    expect(usage.bytes).toBeLessThanOrEqual(100 * MB)
    expect(objects.size).toBe(usage.saved)
  })

  test('emptying: every file and the list, so all is tried again', async () => {
    expect(objects.size).toBeGreaterThan(0)
    const { removed } = await archive.empty(db)
    expect(removed).toBeGreaterThan(0)
    expect(objects.size).toBe(0)
    const [{ count }] = await db.execute<{ count: string }>(sql`SELECT count(*) AS count FROM media_copies`)
    expect(Number(count)).toBe(0)
    expect(await archive.offered(db)).toBe(true) // still on
    await archive.save(db, { enabled: false }, null)
  })
})
