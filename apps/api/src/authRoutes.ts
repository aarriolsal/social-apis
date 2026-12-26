// The sign-in's routes (/api/auth/…), open without a session: signing in, the second step,
// signing out, one's own password and second factor, and choosing a password with a reset
// link. The browser only gets HttpOnly cookies: the session's, and for the five minutes
// between the password and the code, the pending step's. Every sign-in, failure, sign-out and
// change to a password or second factor goes to the audit log (without passwords or codes).

import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import QRCode from 'qrcode'
import {
  isLoginResult,
  isNewSession,
  type AuthStatus,
  type CredentialStatus,
  type ExtensionSummary,
  type LoginResult,
  type NewSession,
  type SessionSummary,
} from '@social-apis/contracts'
import { recordAudit } from '@social-apis/db'
import { currentUser, forgetSession, PENDING_COOKIE, requestSession, SESSION_COOKIE, Unauthenticated, unauthenticated } from './auth'
import { currentDatabase } from './library'
import { askLogin, isRefusal, loginAvailable, type Refusal } from './login'
import { resolveUser } from './users'

// How each refusal is answered (the web says it in the user's language from the code).
const STATUS: Record<string, 400 | 401 | 403 | 404 | 409 | 429> = {
  invalid_request: 400,
  invalid_credentials: 401,
  too_many_attempts: 429,
  invalid_code: 401,
  expired: 401,
  invalid_token: 400,
  totp_exists: 409,
  totp_missing: 409,
  too_short: 400,
  too_long: 400,
  too_common: 400,
  like_username: 400,
  not_found: 404,
  totp_required: 409,
}

const refused = (context: Context, refusal: Refusal) => {
  if (refusal.retry_after) context.header('retry-after', String(refusal.retry_after))
  return context.json(
    { error: refusal.refused, ...(refusal.retry_after ? { retry_after: refusal.retry_after } : {}) },
    STATUS[refusal.refused] ?? 400,
  )
}

// Where the request came from (to limit attempts and list sessions), as Bun's server says.
const clientIp = (context: Context) => {
  const server = context.env as { requestIP?: (request: Request) => { address: string } | null } | undefined
  return server?.requestIP?.(context.req.raw)?.address ?? ''
}
const clientAgent = (context: Context) => (context.req.header('user-agent') ?? '').slice(0, 300)

// Secure works on http://localhost; anywhere else the app needs HTTPS (a proxy in front).
const cookieOptions = (expires: Date) => ({ httpOnly: true, secure: true, sameSite: 'Strict' as const, path: '/', expires })

const startSession = (context: Context, session: NewSession) => {
  setCookie(context, SESSION_COOKIE, session.token, cookieOptions(new Date(session.expires_at)))
  deleteCookie(context, PENDING_COOKIE, { path: '/', secure: true })
}

const isObjectValue = (value: unknown) => typeof value === 'object' && value !== null
const isList = (value: unknown) => Array.isArray(value)

const body = async (context: Context) => {
  const value = await context.req.json().catch(() => null)
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

// Written down in the audit log, if there's a database (the sign-in works without it).
const audit = async (entry: {
  user: { id: string | null; username: string }
  action: string
  target?: string
  details?: Record<string, unknown>
  ok: boolean
}) => {
  const db = currentDatabase()
  if (db)
    await recordAudit(db, entry).catch((error: unknown) =>
      console.error(`Audit: ${error instanceof Error ? error.message : String(error)}`),
    )
}
const nobody = (username: string) => ({ id: null, username: username.slice(0, 64) })

export const authRoutes = new Hono()

// Whether there's a login here, whether someone is signed in, and whether nobody has a
// password yet (the page says how to make the first one).
authRoutes.get('/session', async (context) => {
  if (!loginAvailable()) return context.json({ login: false, signed_in: true, needs_totp: false, setup_needed: false, totp: false })
  const [status, session] = await Promise.all([
    askLogin<AuthStatus>('status', {}, (value) => typeof value === 'object' && value !== null),
    requestSession(context),
  ])
  if (isRefusal(status)) return refused(context, status)
  // Whether they have a second factor (the profile offers to set it up or turn it off).
  const credentials = session
    ? await askLogin<Record<string, CredentialStatus>>('users-status', { ids: [session.user_id] }, isObjectValue)
    : null
  const totp = credentials && !isRefusal(credentials) ? (credentials[session!.user_id]?.totp ?? false) : false
  return context.json({
    login: true,
    signed_in: Boolean(session),
    needs_totp: session?.needs_totp ?? false,
    setup_needed: status.setup_needed,
    totp,
  })
})

authRoutes.post('/login', async (context) => {
  const { username, password } = await body(context)
  if (typeof username !== 'string' || typeof password !== 'string') return context.json({ error: 'invalid_request' }, 400)
  const result = await askLogin<LoginResult>(
    'login',
    { username, password, ip: clientIp(context), agent: clientAgent(context) },
    isLoginResult,
  )
  if (isRefusal(result)) {
    await audit({ user: nobody(username), action: 'auth.login', details: { refused: result.refused }, ok: false })
    return refused(context, result)
  }
  if (result.kind === 'totp') {
    setCookie(context, PENDING_COOKIE, result.pending, cookieOptions(new Date(Date.now() + 5 * 60_000)))
    return context.json({ step: 'totp' })
  }
  startSession(context, result.session)
  const user = await resolveUser(result.session.user_id).catch(() => null)
  await audit({ user: user ?? nobody(username), action: 'auth.login', ok: true })
  return context.json({ step: 'done', needs_totp: result.session.needs_totp })
})

authRoutes.post('/login/totp', async (context) => {
  const pending = getCookie(context, PENDING_COOKIE)
  if (!pending) return context.json({ error: 'expired' }, 401)
  const { code, recovery } = await body(context)
  const session = await askLogin<NewSession>(
    'login-totp',
    {
      pending,
      ...(typeof code === 'string' ? { code } : {}),
      ...(typeof recovery === 'string' ? { recovery } : {}),
      ip: clientIp(context),
      agent: clientAgent(context),
    },
    isNewSession,
  )
  if (isRefusal(session)) {
    if (session.refused === 'expired') deleteCookie(context, PENDING_COOKIE, { path: '/', secure: true })
    await audit({ user: nobody('(second step)'), action: 'auth.login.totp', details: { refused: session.refused }, ok: false })
    return refused(context, session)
  }
  startSession(context, session)
  const user = await resolveUser(session.user_id).catch(() => null)
  await audit({
    user: user ?? nobody('?'),
    action: 'auth.login',
    details: { with: typeof recovery === 'string' ? 'recovery' : 'totp' },
    ok: true,
  })
  return context.json({ step: 'done', needs_totp: false })
})

authRoutes.post('/logout', async (context) => {
  const token = getCookie(context, SESSION_COOKIE)
  deleteCookie(context, SESSION_COOKIE, { path: '/', secure: true })
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return context.json({ ok: true })
  const user = await currentUser(null, context).catch(() => null)
  await askLogin('logout', { token }, () => true)
  forgetSession(token)
  if (user) await audit({ user, action: 'auth.logout', ok: true })
  return context.json({ ok: true })
})

// What needs a session (any, even one that must still set up the second factor).
const withSession = async (context: Context) => {
  const token = getCookie(context, SESSION_COOKIE)
  if (!token) throw new Unauthenticated()
  return { token, user: await currentUser(null, context) }
}
const signedIn =
  (handler: (context: Context, session: { token: string; user: Awaited<ReturnType<typeof currentUser>> }) => Promise<Response>) =>
  async (context: Context) => {
    try {
      return await handler(context, await withSession(context))
    } catch (error) {
      if (error instanceof Unauthenticated) return unauthenticated(context)
      throw error
    }
  }

// Their own password, knowing the current one; their other sessions end.
authRoutes.post(
  '/password',
  signedIn(async (context, { token, user }) => {
    const { current, next } = await body(context)
    if (typeof current !== 'string' || typeof next !== 'string') return context.json({ error: 'invalid_request' }, 400)
    const result = await askLogin('password', { token, current, next }, (value) => value === true)
    await audit({
      user,
      action: 'auth.password',
      ...(isRefusal(result) ? { details: { refused: result.refused } } : {}),
      ok: !isRefusal(result),
    })
    return isRefusal(result) ? refused(context, result) : context.json({ ok: true })
  }),
)

// A new secret for their authenticator app, as a QR code (and as text, to type it).
authRoutes.post(
  '/totp/begin',
  signedIn(async (context, { token }) => {
    const result = await askLogin<{ uri: string; secret: string }>(
      'totp-begin',
      { token },
      (value) => typeof value === 'object' && value !== null && 'uri' in value,
    )
    if (isRefusal(result)) return refused(context, result)
    const qr = await QRCode.toString(result.uri, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })
    context.header('cache-control', 'no-store')
    return context.json({ qr, secret: result.secret })
  }),
)

// A code from the app turns it on; the recovery codes are shown once.
authRoutes.post(
  '/totp/confirm',
  signedIn(async (context, { token, user }) => {
    const { code } = await body(context)
    if (typeof code !== 'string') return context.json({ error: 'invalid_request' }, 400)
    const result = await askLogin<{ recovery_codes: string[] }>(
      'totp-confirm',
      { token, code },
      (value) => typeof value === 'object' && value !== null && 'recovery_codes' in value,
    )
    await audit({
      user,
      action: 'auth.totp.enable',
      ...(isRefusal(result) ? { details: { refused: result.refused } } : {}),
      ok: !isRefusal(result),
    })
    if (isRefusal(result)) return refused(context, result)
    forgetSession(token)
    context.header('cache-control', 'no-store')
    return context.json(result)
  }),
)

// A reset link: whose it is, if it's still good; then choosing the password with it.
authRoutes.post('/reset/check', async (context) => {
  const { token } = await body(context)
  if (typeof token !== 'string') return context.json({ error: 'invalid_request' }, 400)
  const result = await askLogin<{ username: string } | null>(
    'reset-check',
    { token },
    (value) => value === null || typeof value === 'object',
  )
  if (isRefusal(result)) return refused(context, result)
  return result ? context.json(result) : context.json({ error: 'invalid_token' }, 400)
})

authRoutes.post('/reset', async (context) => {
  const { token, password } = await body(context)
  if (typeof token !== 'string' || typeof password !== 'string') return context.json({ error: 'invalid_request' }, 400)
  const who = await askLogin<{ username: string } | null>('reset-check', { token }, (value) => value === null || typeof value === 'object')
  const result = await askLogin('reset-use', { token, password }, (value) => value === true)
  const username = who && !isRefusal(who) ? who.username : '?'
  await audit({
    user: nobody(username),
    action: 'auth.reset.use',
    target: username,
    ...(isRefusal(result) ? { details: { refused: result.refused } } : {}),
    ok: !isRefusal(result),
  })
  return isRefusal(result) ? refused(context, result) : context.json({ ok: true })
})

// Their own second factor off (not administrators: it's required for them).
authRoutes.post(
  '/totp/disable',
  signedIn(async (context, { token, user }) => {
    const { password, code } = await body(context)
    if (typeof password !== 'string' || typeof code !== 'string') return context.json({ error: 'invalid_request' }, 400)
    const result = await askLogin('totp-disable', { token, password, code }, (value) => value === true)
    await audit({
      user,
      action: 'auth.totp.disable',
      ...(isRefusal(result) ? { details: { refused: result.refused } } : {}),
      ok: !isRefusal(result),
    })
    if (isRefusal(result)) return refused(context, result)
    forgetSession(token)
    return context.json({ ok: true })
  }),
)

// Proving who they are again, before something dangerous (auth.ts `reauthGuard`): 10 minutes.
authRoutes.post(
  '/confirm',
  signedIn(async (context, { token, user }) => {
    const { password, code } = await body(context)
    if (typeof password !== 'string' || (code !== undefined && typeof code !== 'string'))
      return context.json({ error: 'invalid_request' }, 400)
    const result = await askLogin('confirm', { token, password, ...(code ? { code } : {}) }, (value) => value === true)
    await audit({
      user,
      action: 'auth.confirm',
      ...(isRefusal(result) ? { details: { refused: result.refused } } : {}),
      ok: !isRefusal(result),
    })
    if (isRefusal(result)) return refused(context, result)
    forgetSession(token)
    return context.json({ ok: true })
  }),
)

// «Your sessions»: where they're signed in, ending one or all the others.
authRoutes.get(
  '/sessions',
  signedIn(async (context, { token }) => {
    const result = await askLogin<SessionSummary[]>('sessions-list', { token }, isList)
    return isRefusal(result) ? refused(context, result) : context.json({ sessions: result })
  }),
)
authRoutes.delete(
  '/sessions/:id',
  signedIn(async (context, { token, user }) => {
    const result = await askLogin('sessions-revoke', { token, id: context.req.param('id') }, (value) => value === true)
    if (!isRefusal(result)) await audit({ user, action: 'auth.session.end', ok: true })
    return isRefusal(result) ? refused(context, result) : context.json({ ok: true })
  }),
)
authRoutes.post(
  '/sessions/end-others',
  signedIn(async (context, { token, user }) => {
    const result = await askLogin('sessions-revoke', { token, others: true }, (value) => value === true)
    if (!isRefusal(result)) await audit({ user, action: 'auth.session.end_others', ok: true })
    return isRefusal(result) ? refused(context, result) : context.json({ ok: true })
  }),
)

// The browser extension: a code to pair it (shown once), the paired ones, and revoking one.
authRoutes.post(
  '/pair',
  signedIn(async (context, { token, user }) => {
    const result = await askLogin<{ code: string; expires_at: string }>(
      'pair-create',
      { token },
      (value) => isObjectValue(value) && 'code' in value,
    )
    if (isRefusal(result)) return refused(context, result)
    await audit({ user, action: 'auth.extension.pair_code', ok: true })
    context.header('cache-control', 'no-store')
    return context.json(result)
  }),
)
authRoutes.get(
  '/extensions',
  signedIn(async (context, { token }) => {
    const result = await askLogin<ExtensionSummary[]>('extensions-list', { token }, isList)
    return isRefusal(result) ? refused(context, result) : context.json({ extensions: result })
  }),
)
authRoutes.delete(
  '/extensions/:id',
  signedIn(async (context, { token, user }) => {
    const result = await askLogin('extension-revoke', { token, id: context.req.param('id') }, (value) => value === true)
    if (!isRefusal(result)) await audit({ user, action: 'auth.extension.revoke', ok: true })
    return isRefusal(result) ? refused(context, result) : context.json({ ok: true })
  }),
)

// The extension, with the code typed in it: its token, once (it keeps it in its own storage).
authRoutes.post('/pair/use', async (context) => {
  const { code } = await body(context)
  if (typeof code !== 'string') return context.json({ error: 'invalid_request' }, 400)
  const result = await askLogin<{ token: string; user_id: string; username: string }>(
    'pair-use',
    { code, ip: clientIp(context), agent: clientAgent(context) },
    (value) => isObjectValue(value) && 'token' in value,
  )
  if (isRefusal(result)) {
    await audit({ user: nobody('(extension)'), action: 'auth.extension.pair', details: { refused: result.refused }, ok: false })
    return refused(context, result)
  }
  await audit({ user: { id: result.user_id, username: result.username }, action: 'auth.extension.pair', ok: true })
  context.header('cache-control', 'no-store')
  return context.json({ token: result.token, username: result.username })
})
