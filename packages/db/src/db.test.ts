// Against a real PostgreSQL: set TEST_DATABASE_URL (a database only for tests: it is
// emptied) and DATABASE_PASSWORD_FILE if needed. Skipped without it.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { openDatabase, type Database } from './client'
import {
  contentStats,
  followedPosts,
  profileHistory,
  pruneContent,
  searchPosts,
  searchProfiles,
  storeContent,
  topHashtags,
} from './content'
import {
  addSchedule,
  addTarget,
  claimDue,
  finishTarget,
  indexSize,
  listRuns,
  listTargets,
  readSettings,
  recordRun,
  removeTargetById,
  runTargetNow,
  saveSettings,
  syncFollowTargets,
  indexCandidates,
  updateTarget,
} from './jobs'
import {
  clearFollows,
  clearHistory,
  follow,
  HISTORY_LIMIT,
  importLibrary,
  listLibrary,
  recordVisit,
  removeVisit,
  unfollow,
} from './library'
import {
  appSettingsOf,
  databaseSize,
  deleteContent,
  emptiableTables,
  emptyTable,
  listAudit,
  recordAudit,
  resetDatabase,
  setAppSetting,
  tableCascades,
} from './admin'
import { createRole, deleteRole, findRole, listRoles, roleUsers, updateRole, type RoleInfo } from './roles'
import { DEFAULT_USER_PERMISSIONS, allPermissions } from '@social-apis/core'
import { createUser, defaultUser, deleteUser, findUser, updateUser, updateUserSettings, type User } from './users'

const url = process.env.TEST_DATABASE_URL

describe.skipIf(!url)('database', () => {
  let db: Database
  let close: () => Promise<void>
  let userId: string

  beforeAll(async () => {
    ;({ db, close } = await openDatabase(url))
    // Every table but the roles, whatever an earlier run (or a restored copy) left in them.
    const tables = await db.execute<{ name: string }>(
      sql`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'roles'`,
    )
    await db.execute(sql.raw(`TRUNCATE ${[...tables].map((table) => table.name).join(', ')} CASCADE`))
    // The roles of earlier runs: only the built-in ones, as the migration leaves them.
    await db.execute(sql`DELETE FROM roles WHERE NOT built_in`)
    await updateRole(db, 'user', { permissions: DEFAULT_USER_PERMISSIONS })
    userId = (await defaultUser(db)).id
  })
  afterAll(() => close())

  const profile = { network: 'x', kind: 'profile', key: 'NASA', label: '@NASA', path: '/x/@NASA' }

  test('there is one default user', async () => {
    expect((await defaultUser(db)).id).toBe(userId)
  })

  test('the default user is an administrator, and stays one', async () => {
    const admin = await defaultUser(db)
    expect([admin.username, admin.role]).toEqual(['admin', 'admin'])
    expect(await updateUser(db, admin.id, { role: 'user' })).toBe('default_user')
    expect(await updateUser(db, admin.id, { disabled: true })).toBe('default_user')
    expect(await deleteUser(db, admin.id)).toBe('default_user')
  })

  test('usernames are unique ignoring case, and admins can be added and removed', async () => {
    expect(await createUser(db, { username: 'ADMIN', name: 'Otro' })).toBe('username_taken')
    const second = (await createUser(db, { username: 'ana', name: 'Ana', role: 'admin' })) as User
    expect(second.role).toBe('admin')
    expect(await updateUser(db, second.id, { username: 'Admin' })).toBe('username_taken')
    expect(((await updateUser(db, second.id, { role: 'user', name: 'Ana B' })) as User).name).toBe('Ana B')
    expect(((await updateUser(db, second.id, { disabled: true })) as User).disabled_at).not.toBeNull()
    expect(await deleteUser(db, second.id)).toBe(true)
    expect(await findUser(db, second.id)).toBeNull()
  })

  test('roles: built-in ones, the administrator with everything and unchangeable', async () => {
    const [admin, user] = await listRoles(db)
    expect([admin.id, user.id]).toEqual(['admin', 'user'])
    expect(admin.locked && admin.built_in).toBe(true)
    expect(admin.permissions).toEqual(allPermissions())
    expect(user.permissions).toEqual(DEFAULT_USER_PERMISSIONS)
    expect(await updateRole(db, 'admin', { permissions: [] })).toBe('locked_role')
    expect(await deleteRole(db, 'user')).toBe('built_in_role')
    expect(await updateRole(db, 'nope', { name: 'x' })).toBe('not_found')
  })

  test('roles: created with what they imply, changed, given to users, removed when unused', async () => {
    const created = (await createRole(db, {
      id: 'auditor',
      name: 'Auditor',
      permissions: ['admin.database.destructive', 'network.x'],
    })) as RoleInfo
    expect(created.permissions).toEqual(['network.x', 'admin.database', 'admin.database.destructive'])
    expect(await createRole(db, { id: 'auditor', name: 'Otro', permissions: [] })).toBe('role_taken')
    const changed = (await updateRole(db, 'auditor', { name: 'Auditoría', permissions: ['admin.audit'] })) as RoleInfo
    expect([changed.name, changed.permissions]).toEqual(['Auditoría', ['admin.audit']])

    expect(await createUser(db, { username: 'luis', name: 'Luis', role: 'nope' })).toBe('role_not_found')
    const luis = (await createUser(db, { username: 'luis', name: 'Luis', role: 'auditor' })) as User
    expect(luis.role).toBe('auditor')
    expect(await updateUser(db, luis.id, { role: 'nope' })).toBe('role_not_found')
    expect((await roleUsers(db)).auditor).toBe(1)
    expect(await deleteRole(db, 'auditor')).toBe('role_in_use')

    await updateUser(db, luis.id, { role: 'user' })
    expect(await deleteRole(db, 'auditor')).toBe(true)
    expect(await findRole(db, 'auditor')).toBeNull()
    await deleteUser(db, luis.id)
  })

  test('the administration writes down what it does, keeps settings and measures the tables', async () => {
    const admin = await defaultUser(db)
    await recordAudit(db, { user: admin, action: 'table.empty', target: 'visits', ok: true })
    await recordAudit(db, { user: admin, action: 'network.disable', target: 'x', details: { reason: 'test' }, ok: false })
    const entries = await listAudit(db)
    expect(entries.map((entry) => [entry.action, entry.ok, entry.username])).toEqual([
      ['network.disable', false, 'admin'],
      ['table.empty', true, 'admin'],
    ])
    expect((await listAudit(db, { before: entries[0].id })).map((entry) => entry.action)).toEqual(['table.empty'])
    await setAppSetting(db, 'disabled_networks', ['x'], admin.id)
    await setAppSetting(db, 'disabled_networks', [], admin.id)
    expect(await appSettingsOf(db)).toEqual({ disabled_networks: [] })
    const size = await databaseSize(db)
    expect(size.bytes).toBeGreaterThan(0)
    expect(size.tables.find((table) => table.name === 'audit_log')?.rows).toBe(2)
    expect(size.tables.some((table) => table.name.startsWith('__'))).toBe(false)
  })

  test('tables can be emptied, never the users', async () => {
    const emptiable = await emptiableTables(db)
    expect(emptiable).toContain('posts')
    expect(emptiable).not.toContain('users')
    expect((await tableCascades(db)).profiles).toContain('posts')
    expect(await emptyTable(db, 'users')).toBeNull()
    expect(await emptyTable(db, 'nope; DROP TABLE users')).toBeNull()
    await follow(db, userId, profile)
    expect((await emptyTable(db, 'follows'))?.table).toBe('follows')
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('preferences change one by one, and null removes one', async () => {
    expect(await updateUserSettings(db, userId, { theme: 'dark', autoplay: false })).toEqual({ theme: 'dark', autoplay: false })
    expect(await updateUserSettings(db, userId, { theme: null, language: 'en' })).toEqual({ autoplay: false, language: 'en' })
    expect((await findUser(db, userId))?.settings).toEqual({ autoplay: false, language: 'en' })
  })

  test('follows once per item, ignoring case, and unfollows', async () => {
    await follow(db, userId, profile)
    await follow(db, userId, { ...profile, key: 'nasa', label: '@nasa' })
    const items = await listLibrary(db, userId, 'favorites')
    expect(items.map((item) => item.label)).toEqual(['@nasa'])
    await unfollow(db, userId, { network: 'x', kind: 'profile', key: 'Nasa' })
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('each user has their own', async () => {
    const other = (await createUser(db, { username: 'otra', name: 'Otra' })) as User
    await follow(db, other.id, profile)
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
    expect((await listLibrary(db, other.id, 'favorites')).length).toBe(1)
  })

  test('history: newest first, filtered by network, removable', async () => {
    await recordVisit(db, userId, { ...profile, at: 1_000 })
    await recordVisit(db, userId, { network: 'tiktok', kind: 'profile', key: 'nasa', label: '@nasa', path: '/tiktok/@nasa', at: 2_000 })
    await recordVisit(db, userId, { ...profile, at: 3_000 })
    expect((await listLibrary(db, userId, 'history')).map((item) => [item.network, item.at])).toEqual([
      ['x', 3_000],
      ['tiktok', 2_000],
    ])
    expect((await listLibrary(db, userId, 'history', ['tiktok'])).length).toBe(1)
    await removeVisit(db, userId, { network: 'tiktok', kind: 'profile', key: 'NASA' })
    await clearHistory(db, userId, ['x'])
    expect(await listLibrary(db, userId, 'history')).toEqual([])
  })

  test('follows: unfollowing everything of some networks leaves the others', async () => {
    const item = (network: string, key: string) => ({ network, kind: 'profile', key, label: key, path: `/${network}/${key}` })
    await follow(db, userId, item('x', 'a'))
    await follow(db, userId, item('x', 'b'))
    await follow(db, userId, item('threads', 'c'))
    await clearFollows(db, userId, ['x'])
    expect((await listLibrary(db, userId, 'favorites')).map((each) => each.key)).toEqual(['c'])
    await clearFollows(db, userId, ['threads'])
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
  })

  test('history: a search keeps the account it was made with (the last one)', async () => {
    const search = { network: 'x', kind: 'search', key: 'navidad', label: '«navidad»', path: '/x/search?q=navidad' }
    await recordVisit(db, userId, { ...search, account: 'first' })
    await recordVisit(db, userId, { ...search, account: 'second' })
    await recordVisit(db, userId, { network: 'threads', kind: 'search', key: 'hola', label: '«hola»', path: '/threads/search?q=hola' })
    const history = await listLibrary(db, userId, 'history')
    expect(history.map((item) => [item.key, item.account])).toEqual([
      ['hola', null],
      ['navidad', 'second'],
    ])
    // What is followed has no account.
    await follow(db, userId, search)
    expect('account' in (await listLibrary(db, userId, 'favorites'))[0]).toBe(false)
    await clearHistory(db, userId, ['x', 'threads'])
    await unfollow(db, userId, search)
  })

  test(`history keeps the latest ${HISTORY_LIMIT}`, async () => {
    for (let index = 0; index <= HISTORY_LIMIT; index++)
      await recordVisit(db, userId, {
        network: 'x',
        kind: 'post',
        key: String(index),
        label: String(index),
        path: `/x/status/${index}`,
        at: index + 1,
      })
    const history = await listLibrary(db, userId, 'history')
    expect(history.length).toBe(HISTORY_LIMIT)
    expect(history.at(-1)?.key).toBe('1')
    await clearHistory(db, userId, ['x'])
  }, 60_000)

  test('imports what a browser had, twice without duplicates', async () => {
    const stored = { favorites: [{ ...profile, at: 5_000 }], history: [{ ...profile, at: 6_000 }] }
    await importLibrary(db, userId, stored)
    await importLibrary(db, userId, stored)
    expect((await listLibrary(db, userId, 'favorites')).map((item) => item.at)).toEqual([5_000])
    expect((await listLibrary(db, userId, 'history')).map((item) => item.at)).toEqual([6_000])
  })

  describe('content', () => {
    const post = (id: string, text: string, extra: Record<string, unknown> = {}) => ({
      network: 'x',
      externalId: id,
      author: { username: 'NASA', name: 'NASA', avatarUrl: 'https://img/nasa.jpg' },
      text,
      createdAt: `2026-12-${String(10 + Number(id)).padStart(2, '0')}T10:00:00Z`,
      path: `/x/status/${id}`,
      media: [],
      likes: 10,
      ...extra,
    })

    test('keeps posts once, with the longest text, their hashtags and their author', async () => {
      await storeContent(db, {
        profiles: [{ network: 'x', username: 'NASA', name: 'NASA', followers: 100 }],
        posts: [
          post('1', 'Lanzamiento de #Artemis con @esa…'),
          post('2', 'Foto de Marte', { media: [{ type: 'photo', url: 'https://img/m.jpg' }] }),
        ],
      })
      await storeContent(db, { posts: [post('1', 'Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live')] })
      const all = await searchPosts(db, {})
      expect(all.total).toBe(2)
      expect(all.posts[1].text).toBe('Lanzamiento de #Artemis con @esa, en directo: https://nasa.gov/live')
      expect(all.posts[1].author?.avatar_url).toBe('https://img/nasa.jpg')
    })

    test('searches words without accents, phrases, exclusions, filters and hashtags', async () => {
      await storeContent(db, { posts: [post('3', 'Misión a Marte cancelada', { network: 'threads', path: '/threads/post/3' })] })
      expect((await searchPosts(db, { query: 'mision' })).total).toBe(1)
      expect((await searchPosts(db, { query: 'marte' })).total).toBe(2)
      expect((await searchPosts(db, { query: 'marte -cancelada' })).total).toBe(1)
      expect((await searchPosts(db, { query: '"foto de marte"' })).total).toBe(1)
      expect((await searchPosts(db, { query: 'marte', network: 'threads' })).total).toBe(1)
      expect((await searchPosts(db, { query: 'marte', withMedia: true })).posts.map((item) => item.id)).toEqual(['2'])
      expect((await searchPosts(db, { query: '#artemis' })).posts.map((item) => item.id)).toEqual(['1'])
      expect((await searchPosts(db, { from: '2026-12-12' })).total).toBe(2)
      expect((await topHashtags(db)).hashtags[0]).toMatchObject({ tag: 'artemis', posts: 1 })
      // Hashtags given apart from the text count too.
      await storeContent(db, { posts: [post('4', 'Sin etiqueta en el texto', { hashtags: ['#Luna'] })] })
      expect((await searchPosts(db, { query: '#luna' })).posts.map((item) => item.id)).toEqual(['4'])
      // Several hashtags: any of them, or all of them.
      await storeContent(db, { posts: [post('5', 'Las dos: #Luna y #Artemis')] })
      const ids = async (mode: 'any' | 'all') =>
        (await searchPosts(db, { hashtag: ['luna', '#Artemis'], hashtagMode: mode })).posts.map((item) => item.id).sort()
      expect(await ids('any')).toEqual(['1', '4', '5'])
      expect(await ids('all')).toEqual(['5'])
      // Where they were kept from.
      await storeContent(db, { posts: [post('6', 'En tendencia')], source: { kind: 'trend', key: 'place:ES' } })
      expect((await searchPosts(db, { origin: 'trend' })).posts.map((item) => item.id)).toEqual(['6'])
      await db.execute(sql`DELETE FROM posts WHERE external_id IN ('5', '6')`)
    })

    test('finds profiles by similar names, with their figures over time', async () => {
      expect((await searchProfiles(db, 'nasa', { network: 'x' })).profiles.map((item) => item.username)).toEqual(['NASA'])
      // The Threads post made its author there too.
      expect((await searchProfiles(db, 'nasa')).profiles.map((item) => item.network).sort()).toEqual(['threads', 'x'])
      await storeContent(db, { profiles: [{ network: 'x', username: 'nasa', followers: 200 }] })
      const history = await profileHistory(db, 'x', 'nasa')
      // One snapshot per hour: the second one waits.
      expect(history?.snapshots.map((item) => item.followers)).toEqual([100])
      expect(history?.profile.followers).toBe(200)
      expect(history?.posts.length).toBe(3)
      expect((await contentStats(db)).posts).toBe(4)
    })

    test('pruning keeps what followed profiles posted', async () => {
      await db.execute(sql`UPDATE posts SET last_seen = now() - interval '400 days'`)
      await follow(db, userId, { network: 'x', kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' })
      expect((await pruneContent(db, 365)).posts).toBe(1)
      expect((await searchPosts(db, {})).posts.map((item) => item.network)).toEqual(['x', 'x', 'x'])
    })
  })

  describe('background jobs', () => {
    test('what users follow becomes jobs, and stops being one when unfollowed', async () => {
      await follow(db, userId, { network: 'threads', kind: 'tag', key: 'otan', label: '#otan', path: '/threads/tag/otan' })
      await follow(db, userId, { network: 'threads', kind: 'post', key: 'abc', label: 'x', path: '/threads/post/abc' })
      await syncFollowTargets(db, { threads: ['profile', 'tag'], x: ['profile'] }, 120)
      expect(
        (await listTargets(db, { sources: ['follow'] })).map((target) => `${target.network}:${target.kind}:${target.key}`).sort(),
      ).toEqual(['threads:tag:otan', 'x:profile:NASA'])
      await unfollow(db, userId, { network: 'threads', kind: 'tag', key: 'otan' })
      await syncFollowTargets(db, { threads: ['profile', 'tag'], x: ['profile'] }, 120)
      expect((await listTargets(db, { sources: ['follow'] })).map((target) => target.key)).toEqual(['NASA'])
    })

    test('two workers never take the same job; failures wait longer', async () => {
      await addTarget(db, { network: 'telegram', kind: 'profile', key: 'durov', source: 'seed', intervalMinutes: 60 })
      const [first, second] = await Promise.all([claimDue(db, 5, ['telegram', 'x']), claimDue(db, 5, ['telegram', 'x'])])
      const taken = [...first, ...second].map((target) => target.key).sort()
      expect(taken).toEqual(['NASA', 'durov'])
      expect(await claimDue(db, 5, ['telegram', 'x'])).toEqual([])
      const durov = [...first, ...second].find((target) => target.key === 'durov')!
      await finishTarget(db, durov.id, { ok: false, error: 'boom' })
      await finishTarget(db, durov.id, { ok: false, error: 'boom' })
      const [after] = await listTargets(db, { network: 'telegram' })
      expect(after.fails).toBe(2)
      // 60 min × 2² after the second failure.
      expect(Math.round((new Date(after.next_run).getTime() - Date.now()) / 60_000)).toBe(240)
      await finishTarget(db, durov.id, { ok: true, cursor: { before: 10, pages: 1 }, size: 9_000_000 })
      expect((await listTargets(db, { network: 'telegram' }))[0]).toMatchObject({
        fails: 0,
        last_error: null,
        cursor: { before: 10, pages: 1 },
        size: 9_000_000,
      })
      expect(await indexSize(db, 'telegram')).toBe(1)
    })

    test('collections set up by hand: apart from what is followed, paused, run now and their runs', async () => {
      // The same as a followed profile, but its own job.
      const nasa = await addSchedule(db, {
        network: 'x',
        kind: 'profile',
        key: 'nasa',
        name: '@nasa',
        params: { key: 'nasa' },
        intervalMinutes: 60,
      })
      const trends = await addSchedule(db, {
        network: 'x',
        kind: 'trending',
        key: 'place=ES&lang=es&period=day',
        name: 'España · Hoy',
        params: { place: 'ES', lang: 'es', period: 'day' },
        intervalMinutes: 180,
      })
      // Twice is the same one.
      expect(
        (
          await addSchedule(db, {
            ...trends,
            kind: 'trending',
            key: trends.key,
            name: 'España',
            params: trends.params,
            intervalMinutes: 360,
          })
        ).id,
      ).toBe(trends.id)
      const keys = (await listTargets(db, { network: 'x' })).map((target) => `${target.source}:${target.kind}:${target.key}`).sort()
      expect(keys).toEqual(['follow:profile:NASA', 'schedule:profile:nasa', 'schedule:trending:place=ES&lang=es&period=day'])

      expect((await updateTarget(db, trends.id, { state: 'paused', intervalMinutes: 720 }))?.state).toBe('paused')
      expect((await claimDue(db, 10, ['x'])).map((target) => target.id)).not.toContain(trends.id)
      // Running it now resumes it.
      expect((await runTargetNow(db, trends.id))?.state).toBe('active')
      const [taken] = (await claimDue(db, 10, ['x'])).filter((target) => target.id === trends.id)
      expect(taken.params).toEqual({ place: 'ES', lang: 'es', period: 'day' })

      await recordRun(db, { target: taken, startedAt: new Date(Date.now() - 1500), ok: true, posts: 25 })
      await recordRun(db, { target: taken, startedAt: new Date(), ok: false, posts: 0, error: 'HTTP 503' })
      expect((await listRuns(db, { target: trends.id })).runs.map((run) => [run.ok, run.posts, run.name])).toEqual([
        [false, 0, 'España'],
        [true, 25, 'España'],
      ])
      expect((await listRuns(db, { failed: true })).total).toBe(1)
      // The runs stay when the collection goes.
      await removeTargetById(db, trends.id)
      await removeTargetById(db, nasa.id)
      expect((await listRuns(db, {})).runs[0].target_id).toBeNull()

      await saveSettings(db, { paused: true, followMinutes: 90 })
      await saveSettings(db, { followMinutes: 60 })
      expect(await readSettings(db)).toEqual({ paused: true, followMinutes: 60 })
    })

    test('channels mentioned or linked in kept Telegram posts are candidates', async () => {
      await storeContent(db, {
        posts: [
          {
            network: 'telegram',
            externalId: 'durov/1',
            author: { username: 'durov' },
            text: 'Mirad @TelegramTips y https://t.me/s/contest/12, y otra vez https://t.me/contest',
            path: '/telegram/@durov/1',
            mentions: ['telegram'],
          },
        ],
      })
      const telegram = {
        network: 'telegram',
        kind: 'profile',
        key: '^[A-Za-z][A-Za-z0-9_]{3,31}$',
        links: {
          domains: ['t.me', 'telegram.me'],
          pattern: '^https?://(?:t|telegram)\\.me/(?:s/)?([A-Za-z][A-Za-z0-9_]{3,31})(?:[/?#]|$)',
        },
      }
      expect((await indexCandidates(db, { ...telegram, author: 'durov', limit: 10 })).map((row) => [row.username, row.times])).toEqual([
        ['contest', 2],
        // Ties in alphabetical order (always the same, however the rows are stored).
        ['telegram', 1],
        ['TelegramTips', 1],
      ])
    })

    test('«Para ti» from the database: by author, hashtag and where posts were kept from', async () => {
      await follow(db, userId, { network: 'instagram', kind: 'place', key: '123', label: 'Madrid', path: '/instagram/locations/123' })
      await follow(db, userId, { network: 'threads', kind: 'tag', key: 'luna', label: '#luna', path: '/threads/tag/luna' })
      await storeContent(db, {
        source: { kind: 'place', key: '123' },
        posts: [
          { network: 'instagram', externalId: 'ig1', text: 'Atardecer', path: '/instagram/p/ig1', createdAt: '2026-12-20T10:00:00Z' },
        ],
      })
      await storeContent(db, {
        posts: [
          { network: 'threads', externalId: 't1', text: 'Hoy #Luna llena', path: '/threads/post/t1', createdAt: '2026-12-21T10:00:00Z' },
        ],
      })
      const feed = await followedPosts(db, userId)
      expect(feed.posts.map((post) => [post.id, post.items])).toEqual([
        ['t1', ['threads:tag:luna']],
        ['ig1', ['instagram:place:123']],
        ['4', ['x:profile:NASA']],
        ['2', ['x:profile:NASA']],
        ['1', ['x:profile:NASA']],
      ])
    })
  })

  test('deleting the content keeps what users follow; resetting keeps only the users', async () => {
    await follow(db, userId, profile)
    await deleteContent(db)
    expect((await listLibrary(db, userId, 'favorites')).length).toBeGreaterThan(0)
    const emptied = await resetDatabase(db)
    expect(emptied).toContain('follows')
    expect(await listLibrary(db, userId, 'favorites')).toEqual([])
    expect((await defaultUser(db)).id).toBe(userId)
  })
})
