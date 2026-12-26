// The administration's users (/api/admin/users…): who they are, their role, their sign-in
// (reset links, sessions, second factor) and deleting them with what they leave.

import { ROLE_ID } from '@social-apis/core'
import { USERNAME, type CredentialStatus, type UserChange } from '@social-apis/contracts'
import { listLibrary, userTotals, recordAudit } from '@social-apis/db'
import { forgetUserAccounts } from '@social-apis/accounts'
import { mayChangeUser } from './access'
import { forgetCurrentUser, refuse } from './auth'
import { createUser, deleteUser, findUser, listUsers, updateUser } from './users'
import { askLogin, isRefusal, loginAvailable } from './login'
import { isBody, readBody, readJson } from '@social-apis/core/server'
import { audited, text, type AdminEnv } from './adminCommon'
import type { Context, Hono } from 'hono'

// A request to the accounts' routes (/api/accounts/…) made as another user.
export type AccountsAs = (userId: string, request: Request) => Promise<Response>

const USER_ERRORS = {
  username_taken: [409, 'That username is taken'],
  last_admin: [409, 'There must always be an enabled administrator'],
  default_user: [409, 'The default user is always an enabled administrator'],
  role_not_found: [400, 'That role does not exist'],
  not_found: [404, 'Not Found'],
} as const

// Checks what the web sends to create or change a user; a string is what's wrong.
const parseUser = (body: unknown, partial: boolean): UserChange | string => {
  if (!isBody(body)) return 'Invalid body'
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

// The networks with a connected account, in the accounts' list (/api/accounts) as it came.
const connectedNetworks = (list: unknown): string[] =>
  isBody(list) && Array.isArray(list.accounts)
    ? list.accounts.flatMap((account) =>
        isBody(account) && account.connected === true && typeof account.network === 'string' ? [account.network] : [],
      )
    : []

const credentialsOf = async (ids: string[]) => {
  if (!loginAvailable()) return null
  const found = await askLogin<Record<string, CredentialStatus>>(
    'users-status',
    { ids },
    (value) => typeof value === 'object' && value !== null,
  ).catch(() => null)
  return found && !isRefusal(found) ? found : null
}

// Their sign-in: a link to choose a password, ending their sessions, removing their second factor.
const signInRoutes = (routes: Hono<AdminEnv>) => {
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
}

// Who they are: the list, one of them, a new one and a change.
const userRoutes = (routes: Hono<AdminEnv>) => {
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

  routes.post('/users', async (context) => {
    const change = parseUser(await readJson(context), false)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    // parseUser asks for both when it isn't a change (partial: false).
    const { username, name } = change
    if (!username || !name) return context.json({ error: 'Invalid body' }, 400)
    if (!mayChangeUser(context.get('user'), null, change.role)) return refuse(context)
    const created = await audited(
      context,
      { action: 'user.create', target: change.username, details: { role: change.role ?? 'user' } },
      () => createUser({ username, name, ...(change.role ? { role: change.role } : {}) }),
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
    const change = parseUser(await readJson(context), true)
    if (typeof change === 'string') return context.json({ error: change }, 400)
    if (!mayChangeUser(context.get('user'), user, change.role)) return refuse(context)
    const action =
      change.disabled === true ? 'user.disable' : change.disabled === false ? 'user.enable' : change.role ? 'user.role' : 'user.update'
    const updated = await audited(context, { action, target: user.username, details: { ...change } }, () => updateUser(user.id, change))
    forgetCurrentUser()
    if (typeof updated === 'string') return context.json({ error: updated, message: USER_ERRORS[updated][1] }, USER_ERRORS[updated][0])
    return context.json({ user: updated })
  })
}

// Deleting them, and what they reach as them (their accounts).
const removalRoutes = (routes: Hono<AdminEnv>, accountsAs: AccountsAs) => {
  // Body { confirm: their username }. Their accounts go too.
  routes.delete('/users/:id', async (context) => {
    const user = await findUser(context.req.param('id'))
    if (!user) return context.json({ error: 'Not Found' }, 404)
    const body = await readBody(context)
    if (body?.confirm !== user.username) return context.json({ error: 'confirm_mismatch', message: 'Type the username to confirm' }, 400)
    if (!mayChangeUser(context.get('user'), user)) return refuse(context)
    const result = await audited(context, { action: 'user.delete', target: user.username }, async () => {
      const removed = await deleteUser(user.id)
      if (removed !== true) return removed
      // Each service forgets their session; then whatever is left of them in DATA_DIR. (What
      // they follow and their history go with the users service's event, userEvents.ts.)
      const origin = new URL(context.req.url).origin
      const connected = await accountsAs(user.id, new Request(`${origin}/api/accounts`))
        .then(async (answer): Promise<unknown> => answer.json())
        .then(connectedNetworks, () => [])
      for (const network of connected)
        await accountsAs(user.id, new Request(`${origin}/api/accounts/${network}`, { method: 'DELETE' })).catch(() => undefined)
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
}

export const adminUserRoutes = (routes: Hono<AdminEnv>, { accountsAs }: { accountsAs: AccountsAs }) => {
  userRoutes(routes)
  signInRoutes(routes)
  removalRoutes(routes, accountsAs)
}
