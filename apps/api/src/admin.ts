// The administration (/api/admin, the web's /admin): for whoever's role has some of its
// permissions, each part for its own (access.ts says which), and everything that changes
// something is written down in the audit log.

import { Hono, type Context } from 'hono'
import type { NetworkApi } from '@social-apis/core/server'
import { isPermission, ROLE_ID } from '@social-apis/core'
import { USERNAME, type CredentialStatus, type RoleChange, type UserChange } from '@social-apis/contracts'
import {
  adminSummary,
  databaseSize,
  listLibrary,
  userTotals,
  deleteContent,
  emptiableTables,
  emptyTable,
  listAudit,
  pruneContent,
  recordAudit,
  resetDatabase,
  setAppSetting,
  tableCascades,
  vacuumDatabase,
} from '@social-apis/db'
import { forgetUserAccounts } from '@social-apis/accounts'
import { BackupError, backupsAvailable, deleteBackup, listBackups, makeBackup, openBackup } from './backups'
import { endpointKey, forgetAppConfig, loadAppConfig } from './appConfig'
import { mayChangeRole, mayChangeUser } from './access'
import type { ServicesStatus } from './services'
import { forgetCurrentUser, refuse, requirePermission, type AuthEnv } from './auth'
import { currentDatabase } from './library'
import { currentSettings } from './worker'
import {
  createRole,
  createUser,
  deleteRole,
  deleteUser,
  findUser,
  listRoles,
  listUsers,
  resetUserSettings,
  updateRole,
  updateUser,
} from './users'
import { askLogin, isRefusal, loginAvailable } from './login'
import { parseMediaChange, type MediaArchive } from './mediaArchive'

export type AdminEnv = AuthEnv

// Runs a change and writes down who did it and whether it worked. `details`: what tells the
// change apart (never secrets). A result that's a string is a refusal ('last_admin'…): written
// down as not done, with it.
export const audited = async <T>(
  context: Context<AdminEnv>,
  { action, target, details }: { action: string; target?: string | null; details?: Record<string, unknown> },
  run: () => Promise<T>,
): Promise<T> => {
  const entry = { user: context.get('user'), action, target, details }
  try {
    const result = await run()
    const refused = typeof result === 'string'
    await recordAudit(context.get('db'), { ...entry, details: refused ? { ...details, refused: result } : details, ok: !refused })
    return result
  } catch (error) {
    await recordAudit(context.get('db'), {
      ...entry,
      details: { ...details, error: error instanceof Error ? error.message : String(error) },
      ok: false,
    })
    throw error
  }
}

const STARTED_AT = new Date().toISOString()

export type ServicesHealth = () => Promise<{ in_process: string[]; services: Record<string, 'ok' | 'down'> }>

// A request to the accounts' routes (/api/accounts/…) made as another user.
export type AccountsAs = (userId: string, request: Request) => Promise<Response>

export const adminRoutes = ({
  apis,
  health,
  status,
  accountsAs,
  media,
}: {
  apis: NetworkApi[]
  // The copies of the archive's photos and videos (mediaArchive.ts).
  media?: MediaArchive
  health: ServicesHealth
  // How every service is, from the watchdog (services.ts).
  status: () => Promise<ServicesStatus>
  accountsAs: AccountsAs
}) => {
  const byId = new Map(apis.map((api) => [api.id, api]))
  const routes = new Hono<AdminEnv>()
  // The user and the database for every route (403 for who may not enter at all; each part's
  // own permission was checked before, by access.ts).
  routes.use('*', requirePermission(currentDatabase))

  // How the app is: its services, the database, the users and the jobs.
  routes.get('/overview', async (context) => {
    const db = context.get('db')
    const [services, size, summary, jobs, users] = await Promise.all([
      status(),
      databaseSize(db),
      adminSummary(db),
      currentSettings(db),
      listUsers().catch(() => null),
    ])
    return context.json({
      started_at: STARTED_AT,
      runtime: `Bun ${Bun.version}`,
      services,
      database: { bytes: size.bytes, tables: size.tables.length },
      ...summary,
      // The users service not answering doesn't keep the rest from showing.
      users: users && {
        total: users.length,
        admins: users.filter((user) => user.role === 'admin' && !user.disabled_at).length,
        disabled: users.filter((user) => user.disabled_at).length,
      },
      jobs: { enabled: jobs.enabled, paused: jobs.paused },
    })
  })

  // Every network: whether it's on, whether its service answers, and its endpoints (each on
  // or off).
  routes.get('/networks', async (context) => {
    const [config, services] = await Promise.all([loadAppConfig(context.get('db')), health()])
    return context.json({
      networks: apis.map((api) => ({
        id: api.id,
        enabled: !config.disabled_networks.includes(api.id),
        service: services.in_process.includes(api.id) ? 'in_process' : (services.services[api.id] ?? 'down'),
        endpoints: api.catalog.endpoints.map((endpoint) => ({
          path: endpoint.path,
          group: endpoint.group,
          summary: endpoint.summary,
          enabled: !config.disabled_endpoints.includes(endpointKey(api.id, endpoint.path)),
        })),
      })),
    })
  })

  const toggle = (list: string[], item: string, enabled: boolean) =>
    enabled ? list.filter((each) => each !== item) : [...new Set([...list, item])]

  // Body { enabled }.
  routes.put('/networks/:id', async (context) => {
    const id = context.req.param('id')
    const body = (await context.req.json().catch(() => null)) as { enabled?: unknown } | null
    if (!byId.has(id)) return context.json({ error: 'Unknown network' }, 404)
    if (typeof body?.enabled !== 'boolean') return context.json({ error: 'Give enabled: true or false' }, 400)
    const enabled = body.enabled
    const db = context.get('db')
    await audited(context, { action: enabled ? 'network.enable' : 'network.disable', target: id }, async () => {
      forgetAppConfig()
      const config = await loadAppConfig(db)
      await setAppSetting(db, 'disabled_networks', toggle(config.disabled_networks, id, enabled), context.get('user').id)
      forgetAppConfig()
    })
    return context.json({ ok: true })
  })

  // Body { path, enabled }: the path as in the catalog.
  routes.put('/networks/:id/endpoints', async (context) => {
    const api = byId.get(context.req.param('id'))
    const body = (await context.req.json().catch(() => null)) as { path?: unknown; enabled?: unknown } | null
    if (!api) return context.json({ error: 'Unknown network' }, 404)
    const path = api.catalog.endpoints.find((endpoint) => endpoint.path === body?.path)?.path
    if (!path) return context.json({ error: 'Unknown endpoint' }, 404)
    if (typeof body?.enabled !== 'boolean') return context.json({ error: 'Give enabled: true or false' }, 400)
    const enabled = body.enabled
    const db = context.get('db')
    await audited(context, { action: enabled ? 'endpoint.enable' : 'endpoint.disable', target: endpointKey(api.id, path) }, async () => {
      forgetAppConfig()
      const config = await loadAppConfig(db)
      await setAppSetting(
        db,
        'disabled_endpoints',
        toggle(config.disabled_endpoints, endpointKey(api.id, path), enabled),
        context.get('user').id,
      )
      forgetAppConfig()
    })
    return context.json({ ok: true })
  })

  // ---------------------------------------------------------------- users

  const USER_ERRORS = {
    username_taken: [409, 'That username is taken'],
    last_admin: [409, 'There must always be an enabled administrator'],
    default_user: [409, 'The default user is always an enabled administrator'],
    role_not_found: [400, 'That role does not exist'],
    not_found: [404, 'Not Found'],
  } as const

  const text = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null

  // Checks what the web sends to create or change a user; a string is what's wrong.
  const parseUser = (body: Record<string, unknown> | null, partial: boolean): UserChange | string => {
    if (!body || typeof body !== 'object') return 'Invalid body'
    const change: UserChange = {}
    if ('username' in body || !partial) {
      const username = text(body.username, 32)
      if (!username || !USERNAME.test(username)) return 'Invalid username: 2-32 letters, digits, dots, hyphens or underscores'
      change.username = username
    }
    if ('name' in body || !partial) {
      const name = text(body.name, 80)
      if (!name) return 'Invalid name'
      change.name = name
    }
    if ('role' in body) {
      if (typeof body.role !== 'string' || !ROLE_ID.test(body.role)) return 'Invalid role'
      change.role = body.role
    }
    if ('disabled' in body) {
      if (typeof body.disabled !== 'boolean') return 'Invalid disabled'
      change.disabled = body.disabled
    }
    return change
  }

  const credentialsOf = async (ids: string[]) => {
    if (!loginAvailable()) return null
    const found = await askLogin<Record<string, CredentialStatus>>(
      'users-status',
      { ids },
      (value) => typeof value === 'object' && value !== null,
    ).catch(() => null)
    return found && !isRefusal(found) ? found : null
  }

  // Everyone, with how much they have and whether they have a password and a second factor
  // (unknown, null, if the auth service doesn't answer).
  routes.get('/users', async (context) => {
    const db = context.get('db')
    const [users, totals] = await Promise.all([listUsers(), userTotals(db)])
    const known = await credentialsOf(users.map((user) => user.id))
    return context.json({
      users: users.map((user) => ({
        ...user,
        follows: totals[user.id]?.follows ?? 0,
        visits: totals[user.id]?.visits ?? 0,
        credentials: known?.[user.id] ?? null,
      })),
    })
  })

  // A one-time link (24 hours) for them to choose a password: a new user, or one who forgot
  // it. Shown once to the administrator, who passes it on; the earlier ones stop working.
  routes.post('/users/:id/reset-link', async (context) => {
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    if (!mayChangeUser(context.get('user'), user)) return refuse(context)
    if (user.disabled_at) return context.json({ error: 'user_disabled', message: 'Enable them first' }, 409)
    const link = await audited(context, { action: 'user.reset_link', target: user.username }, () =>
      askLogin<{ token: string; expires_at: string }>(
        'reset-create',
        { user_id: user.id, by: context.get('user').id },
        (value) => typeof value === 'object' && value !== null && 'token' in value,
      ).then((result) => (isRefusal(result) ? result.refused : result)),
    )
    if (typeof link === 'string') return context.json({ error: link }, 400)
    context.header('cache-control', 'no-store')
    // In the fragment: never sent to the server, so never in a log or a Referer.
    return context.json({ url: `${new URL(context.req.url).origin}/reset#${link.token}`, expires_at: link.expires_at })
  })

  // Every session of theirs ends (a lost laptop, someone who shouldn't be in).
  routes.post('/users/:id/end-sessions', async (context) => {
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    if (!mayChangeUser(context.get('user'), user)) return refuse(context)
    await audited(context, { action: 'user.end_sessions', target: user.username }, () =>
      askLogin('sessions-revoke-user', { user_id: user.id }, (value) => value === true).then((result) =>
        isRefusal(result) ? result.refused : result,
      ),
    )
    return context.json({ ok: true })
  })

  // Their second factor goes (they lost their phone) and their sessions end; an administrator
  // sets it up again on signing in.
  routes.post('/users/:id/remove-totp', async (context) => {
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    if (!mayChangeUser(context.get('user'), user)) return refuse(context)
    await audited(context, { action: 'user.totp_remove', target: user.username }, () =>
      askLogin('totp-remove', { user_id: user.id }, (value) => value === true).then((result) =>
        isRefusal(result) ? result.refused : result,
      ),
    )
    return context.json({ ok: true })
  })

  routes.post('/users', async (context) => {
    const change = parseUser(await context.req.json().catch(() => null), false)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    if (!mayChangeUser(context.get('user'), null, change.role)) return refuse(context)
    const created = await audited(
      context,
      { action: 'user.create', target: change.username, details: { role: change.role ?? 'user' } },
      () => createUser({ username: change.username!, name: change.name!, ...(change.role ? { role: change.role } : {}) }),
    )
    if (typeof created === 'string') return context.json({ error: created, message: USER_ERRORS[created][1] }, USER_ERRORS[created][0])
    return context.json({ user: created }, 201)
  })

  // One user and everything of theirs: what they follow, their history and their preferences.
  routes.get('/users/:id', async (context) => {
    const db = context.get('db')
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    const [favorites, history, credentials] = await Promise.all([
      listLibrary(db, user.id, 'favorites'),
      listLibrary(db, user.id, 'history'),
      credentialsOf([user.id]),
    ])
    return context.json({ user, favorites, history, credentials: credentials?.[user.id] ?? null })
  })

  routes.patch('/users/:id', async (context) => {
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    const change = parseUser(await context.req.json().catch(() => null), true)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    if (!mayChangeUser(context.get('user'), user, change.role)) return refuse(context)
    const action =
      change.disabled === true ? 'user.disable' : change.disabled === false ? 'user.enable' : change.role ? 'user.role' : 'user.update'
    const updated = await audited(context, { action, target: user.username, details: { ...change } }, () => updateUser(user.id, change))
    forgetCurrentUser()
    if (typeof updated === 'string') return context.json({ error: updated, message: USER_ERRORS[updated][1] }, USER_ERRORS[updated][0])
    return context.json({ user: updated })
  })

  // Body { confirm: their username }. Their accounts go too.
  routes.delete('/users/:id', async (context) => {
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    const body = (await context.req.json().catch(() => null)) as { confirm?: unknown } | null
    if (body?.confirm !== user.username) return context.json({ error: 'confirm_mismatch', message: 'Type the username to confirm' }, 400)
    if (!mayChangeUser(context.get('user'), user)) return refuse(context)
    const result = await audited(context, { action: 'user.delete', target: user.username }, async () => {
      const removed = await deleteUser(user.id)
      if (removed !== true) return removed
      // Each service forgets their session; then whatever is left of them in DATA_DIR. (What
      // they follow and their history go with the users service's event, userEvents.ts.)
      const origin = new URL(context.req.url).origin
      const list = await accountsAs(user.id, new Request(`${origin}/api/accounts`))
        .then((answer) => answer.json() as Promise<{ accounts: { network: string; connected: boolean }[] }>)
        .catch(() => ({ accounts: [] }))
      for (const account of list.accounts.filter((each) => each.connected))
        await accountsAs(user.id, new Request(`${origin}/api/accounts/${account.network}`, { method: 'DELETE' })).catch(() => undefined)
      forgetUserAccounts(user.id)
      return true
    })
    if (result !== true) return context.json({ error: result, message: USER_ERRORS[result][1] }, USER_ERRORS[result][0])
    return context.json({ ok: true })
  })

  // A user's accounts, as they'd manage them (/api/accounts/…, run as them). Never logged:
  // a session sent here is theirs.
  const userAccounts = async (context: Context<AdminEnv>) => {
    const id = context.req.param('id') ?? ''
    const user = /^[0-9a-f-]{36}$/i.test(id) ? await findUser(id) : null
    if (!user) return context.json({ error: 'Not Found' }, 404)
    if (context.req.method !== 'GET' && !mayChangeUser(context.get('user'), user)) return refuse(context)
    const url = new URL(context.req.url)
    const rest = url.pathname.replace(/^\/api\/admin\/users\/[^/]+\/accounts/, '')
    const request = new Request(`${url.origin}/api/accounts${rest}${url.search}`, context.req.raw)
    if (context.req.method === 'GET') return accountsAs(user.id, request)
    const [, network = '', what = ''] = rest.split('/')
    const action =
      context.req.method === 'DELETE' ? 'user.account.disconnect' : what === 'session' ? 'user.account.connect' : 'user.account.check'
    const answer = await accountsAs(user.id, request)
    // Whether it worked is the answer's (a session the network didn't accept is a 400).
    await recordAudit(context.get('db'), {
      user: context.get('user'),
      action,
      target: `${user.username} ${network}`,
      details: answer.ok ? {} : { status: answer.status },
      ok: answer.ok,
    })
    return answer
  }
  routes.all('/users/:id/accounts', userAccounts)
  routes.all('/users/:id/accounts/*', userAccounts)

  // ---------------------------------------------------------------- roles

  const ROLE_ERRORS = {
    role_taken: [409, 'A role with that id already exists'],
    locked_role: [409, 'The administrator role always has every permission'],
    built_in_role: [409, 'Built-in roles cannot be deleted'],
    role_in_use: [409, 'Some users have this role: give them another one first'],
    not_found: [404, 'Not Found'],
  } as const
  const networkIds = apis.map((api) => api.id)

  // Checks what the web sends to create or change a role; a string is what's wrong.
  const parseRole = (body: Record<string, unknown> | null, partial: boolean): (RoleChange & { id?: string }) | string => {
    if (!body || typeof body !== 'object') return 'Invalid body'
    const change: RoleChange & { id?: string } = {}
    if (!partial) {
      if (typeof body.id !== 'string' || !ROLE_ID.test(body.id)) return 'Invalid id: 2-32 lowercase letters, digits or hyphens'
      change.id = body.id
    }
    if ('name' in body || !partial) {
      const name = text(body.name, 60)
      if (!name) return 'Invalid name'
      change.name = name
    }
    if ('description' in body) {
      if (typeof body.description !== 'string' || body.description.length > 300) return 'Invalid description'
      change.description = body.description.trim()
    }
    if ('permissions' in body || !partial) {
      const permissions = body.permissions
      if (!Array.isArray(permissions)) return 'Invalid permissions'
      const unknown = permissions.filter((permission) => !isPermission(permission, networkIds))
      if (unknown.length) return `Unknown permissions: ${unknown.join(', ')}`
      change.permissions = [...new Set(permissions as string[])]
    }
    return change
  }

  const roleRefused = (context: Context<AdminEnv>, error: keyof typeof ROLE_ERRORS) =>
    context.json({ error, message: ROLE_ERRORS[error][1] }, ROLE_ERRORS[error][0])

  // Every role, with how many users have it.
  routes.get('/roles', async (context) => {
    return context.json({ roles: await listRoles() })
  })

  routes.post('/roles', async (context) => {
    const change = parseRole(await context.req.json().catch(() => null), false)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    const created = await audited(context, { action: 'role.create', target: change.id, details: { permissions: change.permissions } }, () =>
      createRole({
        id: change.id!,
        name: change.name!,
        ...(change.description === undefined ? {} : { description: change.description }),
        permissions: change.permissions!,
      }),
    )
    if (typeof created === 'string') return roleRefused(context, created)
    return context.json({ role: { ...created, users: 0 } }, 201)
  })

  routes.patch('/roles/:id', async (context) => {
    const id = context.req.param('id')
    const change = parseRole(await context.req.json().catch(() => null), true)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    if (!mayChangeRole(context.get('user'), id)) return refuse(context)
    const updated = await audited(context, { action: 'role.update', target: id, details: { ...change } }, () => updateRole(id, change))
    // Who has it may now do more or less.
    forgetCurrentUser()
    if (typeof updated === 'string') return roleRefused(context, updated)
    return context.json({ role: updated })
  })

  routes.delete('/roles/:id', async (context) => {
    const id = context.req.param('id')
    if (!mayChangeRole(context.get('user'), id)) return refuse(context)
    const result = await audited(context, { action: 'role.delete', target: id }, () => deleteRole(id))
    if (result !== true) return roleRefused(context, result)
    return context.json({ ok: true })
  })

  // ---------------------------------------------------------------- database

  // Every table (rows, size, whether it can be emptied and what empties with it) and the copies.
  routes.get('/database', async (context) => {
    const db = context.get('db')
    // Storage not answering doesn't keep the rest from showing: it says why there are no copies.
    const copies = listBackups().then(
      (backups) => ({ backups, error: null }),
      (error: unknown) => ({ backups: [], error: error instanceof Error ? error.message : String(error) }),
    )
    const [size, cascades, emptiable, listed] = await Promise.all([databaseSize(db), tableCascades(db), emptiableTables(db), copies])
    return context.json({
      name: size.name,
      bytes: size.bytes,
      tables: size.tables.map((table) => ({ ...table, emptiable: emptiable.includes(table.name), cascades: cascades[table.name] ?? [] })),
      backups_available: backupsAvailable(),
      backups: listed.backups,
      backups_error: listed.error,
    })
  })

  type Body = { confirm?: unknown; without_backup?: unknown; days?: unknown }
  const bodyOf = async (context: Context<AdminEnv>) => ((await context.req.json().catch(() => null)) ?? {}) as Body

  // Something that deletes: a copy first (unless `without_backup`, written down too), then it.
  const destructive = async (
    context: Context<AdminEnv>,
    body: Body,
    entry: { action: string; target?: string | null; details?: Record<string, unknown> },
    run: () => Promise<unknown>,
  ) => {
    const skip = body.without_backup === true
    try {
      const result = await audited(context, { ...entry, details: { ...entry.details, without_backup: skip } }, async () => {
        const backup = skip ? null : await makeBackup(`before-${entry.action.replace(/^database\./, '')}`)
        const done = await run()
        return { backup: backup?.name ?? null, done }
      })
      forgetAppConfig()
      forgetCurrentUser()
      return context.json({ ok: true, ...result })
    } catch (error) {
      if (error instanceof BackupError) return context.json({ error: 'backup_failed', message: error.message }, 409)
      throw error
    }
  }

  routes.post('/database/tables/:name/empty', async (context) => {
    const db = context.get('db')
    const table = context.req.param('name')
    const body = await bodyOf(context)
    if (!(await emptiableTables(db)).includes(table)) return context.json({ error: 'This table cannot be emptied' }, 400)
    if (body.confirm !== table) return context.json({ error: 'confirm_mismatch', message: 'Type the table name to confirm' }, 400)
    return destructive(context, body, { action: 'database.empty', target: table }, () => emptyTable(db, table))
  })

  // Posts and profiles not seen in `days` days (those of followed profiles stay).
  routes.post('/database/purge', async (context) => {
    const db = context.get('db')
    const body = await bodyOf(context)
    const days = body.days
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 3650)
      return context.json({ error: 'Give days: 1-3650' }, 400)
    return destructive(context, body, { action: 'database.purge', details: { days } }, () => pruneContent(db, days))
  })

  routes.post('/database/content', async (context) => {
    const db = context.get('db')
    const body = await bodyOf(context)
    if (body.confirm !== (await databaseSize(db)).name)
      return context.json({ error: 'confirm_mismatch', message: 'Type the database name to confirm' }, 400)
    return destructive(context, body, { action: 'database.content' }, () => deleteContent(db))
  })

  routes.post('/database/reset', async (context) => {
    const db = context.get('db')
    const body = await bodyOf(context)
    if (body.confirm !== (await databaseSize(db)).name)
      return context.json({ error: 'confirm_mismatch', message: 'Type the database name to confirm' }, 400)
    return destructive(context, body, { action: 'database.reset' }, async () => {
      const emptied = await resetDatabase(db)
      await resetUserSettings()
      return emptied
    })
  })

  // The archive's photos and videos: the settings, how much they take, and emptying them.
  routes.get('/database/media', async (context) => {
    const db = context.get('db')
    if (!media) return context.json({ available: false })
    const [settings, usage] = await Promise.all([media.settings(db), media.usage(db)])
    return context.json({ available: media.available(), networks: apis.map((api) => api.id), settings, usage })
  })

  routes.put('/database/media', async (context) => {
    const db = context.get('db')
    if (!media?.available()) return context.json({ error: 'storage_unavailable', message: 'There is no storage for the copies' }, 409)
    const change = parseMediaChange(
      await context.req.json().catch(() => null),
      apis.map((api) => api.id),
    )
    if (typeof change === 'string') return context.json({ error: change }, 400)
    const settings = await audited(context, { action: 'media.settings', details: { ...change } }, () =>
      media.save(db, change, context.get('user').id),
    )
    return context.json({ settings })
  })

  routes.post('/database/media/empty', async (context) => {
    const db = context.get('db')
    if (!media?.available()) return context.json({ error: 'storage_unavailable', message: 'There is no storage for the copies' }, 409)
    const result = await audited(context, { action: 'media.empty' }, () => media.empty(db))
    return context.json({ ok: true, ...result })
  })

  routes.post('/database/vacuum', async (context) => {
    await audited(context, { action: 'database.vacuum' }, () => vacuumDatabase(context.get('db')))
    return context.json({ ok: true })
  })

  routes.post('/database/backups', async (context) => {
    try {
      const backup = await audited(context, { action: 'backup.create' }, () => makeBackup('manual'))
      return context.json({ backup }, 201)
    } catch (error) {
      if (error instanceof BackupError) return context.json({ error: 'backup_unavailable', message: error.message }, 409)
      throw error
    }
  })

  routes.get('/database/backups/:name', async (context) => {
    const name = context.req.param('name')
    const content = await openBackup(name).catch(() => null)
    if (!content) return context.json({ error: 'Not Found' }, 404)
    await recordAudit(context.get('db'), { user: context.get('user'), action: 'backup.download', target: name, ok: true })
    // Encrypted as it is: only who has the private key can read it.
    return new Response(content, {
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'no-store',
      },
    })
  })

  routes.delete('/database/backups/:name', async (context) => {
    const name = context.req.param('name')
    try {
      const removed = await audited(context, { action: 'backup.delete', target: name }, () => deleteBackup(name))
      if (!removed) return context.json({ error: 'Not Found' }, 404)
      return context.json({ ok: true })
    } catch (error) {
      if (error instanceof BackupError) return context.json({ error: 'backup_unavailable', message: error.message }, 409)
      throw error
    }
  })

  // ?before=<id>: the next page.
  routes.get('/audit', async (context) => {
    const before = Number(context.req.query('before')) || undefined
    return context.json({ entries: await listAudit(context.get('db'), { limit: 50, before }) })
  })

  return routes
}
