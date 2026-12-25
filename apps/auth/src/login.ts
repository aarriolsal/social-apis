// The login: passwords, the second step (TOTP or a recovery code), sessions, the first
// administrator, reset links and the limits on attempts. Who each user is (username, role,
// disabled) is the users service's: asked through `users`.
//
// Limits: twenty attempts a minute from one address; after five failures for a username in
// 15 minutes, a wait that doubles with each one (from 30 s, at most 15 minutes). The same
// answer whether the username exists or not, after the same work (a password is checked
// either way).

import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm'
import type {
  AuthStatus,
  CredentialStatus,
  LoginError,
  LoginResult,
  NewSession,
  ResolvedUser,
  SessionInfo,
  User,
} from '@social-apis/contracts'
import type { AuthDatabase } from './db'
import { checkNothing, checkPassword, hashPassword, passwordProblem } from './passwords'
import { credentials, loginAttempts, pendingLogins, recoveryCodes, resetTokens, sessions, totp } from './schema'
import { decrypt, encrypt, hashToken, newToken, sameText } from './secrets'
import { base32, newTotpSecret, otpauthUri, verifyTotp } from './totp'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const LIMITS = {
  ipPerMinute: 20,
  userFailures: 5,
  userWindowMs: 15 * MINUTE,
  firstWaitMs: 30_000,
  maxWaitMs: 15 * MINUTE,
  pendingMs: 5 * MINUTE,
  pendingFailures: 5,
  resetMs: DAY,
  idleMs: DAY,
  sessionMs: 30 * DAY,
  adminSessionMs: 7 * DAY,
  recoveryCodes: 10,
} as const

export type UsersLookup = {
  lookup: (username: string) => Promise<User | null>
  resolve: (id: string | null) => Promise<ResolvedUser | null>
}

// A refusal, with its code (and, for too many attempts, when to try again).
export class Refused extends Error {
  constructor(
    readonly code: LoginError,
    readonly retryAfter?: number,
  ) {
    super(code)
  }
}

const isAdmin = (user: { role: string }) => user.role === 'admin'
// What a recovery code is, however it was typed.
const normalCode = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, '')

export const createLogin = ({
  db,
  users,
  totpKey,
  revoked = () => {},
  now = () => Date.now(),
}: {
  db: AuthDatabase
  users: UsersLookup
  totpKey: Buffer
  // Someone's sessions just ended (the gateway forgets the ones it kept).
  revoked?: (userId: string) => void
  now?: () => number
}) => {
  const date = (offsetMs = 0) => new Date(now() + offsetMs)

  const startSession = async (
    user: ResolvedUser | User,
    amr: string[],
    needsTotp: boolean,
    ip: string,
    agent: string,
  ): Promise<NewSession> => {
    const token = newToken()
    const expiresAt = date(isAdmin(user) ? LIMITS.adminSessionMs : LIMITS.sessionMs)
    await db.insert(sessions).values({
      tokenHash: hashToken(token),
      userId: user.id,
      amr,
      needsTotp,
      ip,
      agent,
      createdAt: date(),
      lastUsedAt: date(),
      expiresAt,
    })
    return { token, user_id: user.id, expires_at: expiresAt.toISOString(), needs_totp: needsTotp }
  }

  // The session of a token, if it's still good (not revoked, not expired, used within a day).
  const findSession = async (token: string) => {
    const [row] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, date())))
      .limit(1)
    if (!row || now() - row.lastUsedAt.getTime() > LIMITS.idleMs) return null
    return row
  }

  const confirmedTotp = async (userId: string) => {
    const [row] = await db.select().from(totp).where(eq(totp.userId, userId)).limit(1)
    return row?.confirmedAt ? row : null
  }

  const revokeAll = async (userId: string, except?: string) => {
    await db
      .update(sessions)
      .set({ revokedAt: date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), except ? ne(sessions.id, except) : undefined))
    revoked(userId)
  }

  // Throws too_many_attempts when the address or the username has been tried too much.
  const checkLimits = async (username: string, ip: string) => {
    const [{ recent }] = await db
      .select({ recent: sql<number>`count(*)::int` })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.ip, ip), gte(loginAttempts.at, date(-MINUTE))))
    if (recent >= LIMITS.ipPerMinute) throw new Refused('too_many_attempts', 60)
    const tries = await db
      .select({ ok: loginAttempts.ok, at: loginAttempts.at })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.username, username), gte(loginAttempts.at, date(-LIMITS.userWindowMs))))
      .orderBy(desc(loginAttempts.at))
      .limit(50)
    const failures = []
    for (const attempt of tries) {
      if (attempt.ok) break
      failures.push(attempt)
    }
    if (failures.length < LIMITS.userFailures) return
    const waitMs = Math.min(LIMITS.maxWaitMs, LIMITS.firstWaitMs * 2 ** (failures.length - LIMITS.userFailures))
    const leftMs = failures[0].at.getTime() + waitMs - now()
    if (leftMs > 0) throw new Refused('too_many_attempts', Math.ceil(leftMs / 1000))
  }

  const attempt = (username: string, ip: string, ok: boolean) => db.insert(loginAttempts).values({ username, ip, ok, at: date() })

  const status = async (): Promise<AuthStatus> => {
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(credentials)
    return { setup_needed: total === 0 }
  }

  const login = async ({
    username,
    password,
    ip,
    agent,
  }: {
    username: string
    password: string
    ip: string
    agent: string
  }): Promise<LoginResult> => {
    const key = username.trim().toLowerCase()
    await checkLimits(key, ip)
    const user = await users.lookup(username.trim())
    const [credential] =
      user && !user.disabled_at ? await db.select().from(credentials).where(eq(credentials.userId, user.id)).limit(1) : []
    const ok = credential ? await checkPassword(password, credential.passwordHash) : await checkNothing(password)
    await attempt(key, ip, ok)
    if (!ok || !user) throw new Refused('invalid_credentials')
    if (await confirmedTotp(user.id)) {
      const pending = newToken()
      await db.insert(pendingLogins).values({ tokenHash: hashToken(pending), userId: user.id, expiresAt: date(LIMITS.pendingMs) })
      return { kind: 'totp', pending }
    }
    // An administrator without a second factor gets in only to set it up.
    return { kind: 'session', session: await startSession(user, ['pwd'], isAdmin(user), ip, agent) }
  }

  const loginTotp = async ({
    pending,
    code,
    recovery,
    ip,
    agent,
  }: {
    pending: string
    code?: string
    recovery?: string
    ip: string
    agent: string
  }) => {
    const [row] = await db
      .select()
      .from(pendingLogins)
      .where(and(eq(pendingLogins.tokenHash, hashToken(pending)), isNull(pendingLogins.usedAt), gt(pendingLogins.expiresAt, date())))
      .limit(1)
    if (!row || row.failures >= LIMITS.pendingFailures) throw new Refused('expired')
    const user = await users.resolve(row.userId)
    if (!user || user.disabled_at) throw new Refused('expired')
    const good = code ? await useTotpCode(row.userId, code) : await useRecoveryCode(row.userId, recovery ?? '')
    if (!good) {
      await db
        .update(pendingLogins)
        .set({ failures: sql`${pendingLogins.failures} + 1` })
        .where(eq(pendingLogins.tokenHash, row.tokenHash))
      await attempt(user.username.toLowerCase(), ip, false)
      throw new Refused('invalid_code')
    }
    // Once: whoever gets here second finds it used.
    const [claimed] = await db
      .update(pendingLogins)
      .set({ usedAt: date() })
      .where(and(eq(pendingLogins.tokenHash, row.tokenHash), isNull(pendingLogins.usedAt)))
      .returning({ userId: pendingLogins.userId })
    if (!claimed) throw new Refused('expired')
    return startSession(user, ['pwd', 'otp'], false, ip, agent)
  }

  // A code from the app: good now, newer than the last one used (the step is kept atomically,
  // so the same code can't be used twice even at the same moment).
  const useTotpCode = async (userId: string, code: string) => {
    const row = await confirmedTotp(userId)
    if (!row) return false
    const step = verifyTotp(decrypt(totpKey, row.secret, userId), code, { now: now(), lastStep: row.lastStep })
    if (step === null) return false
    const [kept] = await db
      .update(totp)
      .set({ lastStep: step })
      .where(and(eq(totp.userId, userId), lt(totp.lastStep, step)))
      .returning({ step: totp.lastStep })
    return Boolean(kept)
  }

  const useRecoveryCode = async (userId: string, code: string) => {
    const [used] = await db
      .update(recoveryCodes)
      .set({ usedAt: date() })
      .where(and(eq(recoveryCodes.userId, userId), eq(recoveryCodes.codeHash, hashToken(normalCode(code))), isNull(recoveryCodes.usedAt)))
      .returning({ id: recoveryCodes.id })
    return Boolean(used)
  }

  // Who a cookie is. Its last use is written at most once a minute.
  const session = async ({ token }: { token: string }): Promise<SessionInfo | null> => {
    const row = await findSession(token)
    if (!row) return null
    if (now() - row.lastUsedAt.getTime() > MINUTE) await db.update(sessions).set({ lastUsedAt: date() }).where(eq(sessions.id, row.id))
    return {
      id: row.id,
      user_id: row.userId,
      amr: row.amr,
      needs_totp: row.needsTotp,
      created_at: row.createdAt.toISOString(),
      expires_at: row.expiresAt.toISOString(),
    }
  }

  const logout = async ({ token }: { token: string }) => {
    await db
      .update(sessions)
      .set({ revokedAt: date() })
      .where(eq(sessions.tokenHash, hashToken(token)))
    return true
  }

  const sessionOrRefuse = async (token: string) => {
    const row = await findSession(token)
    if (!row) throw new Refused('invalid_token')
    return row
  }

  // Their own password, knowing the current one; their other sessions end.
  const changePassword = async ({ token, current, next }: { token: string; current: string; next: string }) => {
    const row = await sessionOrRefuse(token)
    const [credential] = await db.select().from(credentials).where(eq(credentials.userId, row.userId)).limit(1)
    if (!credential || !(await checkPassword(current, credential.passwordHash))) throw new Refused('invalid_credentials')
    const user = await users.resolve(row.userId)
    if (!user) throw new Refused('not_found')
    const problem = passwordProblem(next, user.username)
    if (problem) throw new Refused(problem)
    await db
      .update(credentials)
      .set({ passwordHash: await hashPassword(next), changedAt: date() })
      .where(eq(credentials.userId, row.userId))
    await revokeAll(row.userId, row.id)
    return true
  }

  // A new secret for the app (not in use until a code from it is confirmed).
  const totpBegin = async ({ token }: { token: string }) => {
    const row = await sessionOrRefuse(token)
    if (await confirmedTotp(row.userId)) throw new Refused('totp_exists')
    const user = await users.resolve(row.userId)
    if (!user) throw new Refused('not_found')
    const secret = newTotpSecret()
    const sealed = encrypt(totpKey, secret, row.userId)
    await db
      .insert(totp)
      .values({ userId: row.userId, secret: sealed, confirmedAt: null, lastStep: -1 })
      .onConflictDoUpdate({ target: totp.userId, set: { secret: sealed, confirmedAt: null, lastStep: -1 } })
    return { uri: otpauthUri({ secret, account: user.username }), secret: base32(secret) }
  }

  // A code from the app turns it on; the recovery codes are given once. This session counts as
  // having used it; others that were waiting to set it up end.
  const totpConfirm = async ({ token, code }: { token: string; code: string }) => {
    const row = await sessionOrRefuse(token)
    const [pendingTotp] = await db.select().from(totp).where(eq(totp.userId, row.userId)).limit(1)
    if (!pendingTotp) throw new Refused('totp_missing')
    if (pendingTotp.confirmedAt) throw new Refused('totp_exists')
    const step = verifyTotp(decrypt(totpKey, pendingTotp.secret, row.userId), code, { now: now() })
    if (step === null) throw new Refused('invalid_code')
    const codes = Array.from({ length: LIMITS.recoveryCodes }, () => {
      const raw = base32(newTotpSecret()).slice(0, 10).toLowerCase()
      return `${raw.slice(0, 5)}-${raw.slice(5)}`
    })
    await db.transaction(async (tx) => {
      await tx.update(totp).set({ confirmedAt: date(), lastStep: step }).where(eq(totp.userId, row.userId))
      await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, row.userId))
      await tx.insert(recoveryCodes).values(codes.map((each) => ({ userId: row.userId, codeHash: hashToken(normalCode(each)) })))
      await tx
        .update(sessions)
        .set({ amr: ['pwd', 'otp'], needsTotp: false })
        .where(eq(sessions.id, row.id))
      await tx
        .update(sessions)
        .set({ revokedAt: date() })
        .where(and(eq(sessions.userId, row.userId), eq(sessions.needsTotp, true), isNull(sessions.revokedAt), ne(sessions.id, row.id)))
    })
    return { recovery_codes: codes }
  }

  // An administrator takes someone's second factor away (they lost their phone): their
  // sessions end, and if they're an administrator they'll set it up again on signing in.
  const totpRemove = async ({ user_id }: { user_id: string }) => {
    await db.delete(totp).where(eq(totp.userId, user_id))
    await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, user_id))
    await revokeAll(user_id)
    return true
  }

  // A link for someone to choose their password (a new user, or one who forgot it); the ones
  // made before for them stop working.
  // `by`: the administrator who asked (the user themselves when it's made on the server).
  const resetCreate = async ({ user_id, by }: { user_id: string; by: string }) => {
    const user = await users.resolve(user_id)
    if (!user) throw new Refused('not_found')
    const token = newToken()
    const expiresAt = date(LIMITS.resetMs)
    await db.transaction(async (tx) => {
      await tx
        .update(resetTokens)
        .set({ usedAt: date() })
        .where(and(eq(resetTokens.userId, user_id), isNull(resetTokens.usedAt)))
      await tx.insert(resetTokens).values({ tokenHash: hashToken(token), userId: user_id, createdBy: by, createdAt: date(), expiresAt })
    })
    return { token, expires_at: expiresAt.toISOString() }
  }

  const findReset = async (token: string) => {
    const [row] = await db
      .select()
      .from(resetTokens)
      .where(and(eq(resetTokens.tokenHash, hashToken(token)), isNull(resetTokens.usedAt), gt(resetTokens.expiresAt, date())))
      .limit(1)
    return row ?? null
  }

  const resetCheck = async ({ token }: { token: string }) => {
    const row = await findReset(token)
    const user = row ? await users.resolve(row.userId) : null
    return user && !user.disabled_at ? { username: user.username } : null
  }

  // Choosing the password with the link: once; every session of theirs ends.
  const resetUse = async ({ token, password }: { token: string; password: string }) => {
    const row = await findReset(token)
    const user = row ? await users.resolve(row.userId) : null
    if (!row || !user || user.disabled_at) throw new Refused('invalid_token')
    const problem = passwordProblem(password, user.username)
    if (problem) throw new Refused(problem)
    const hash = await hashPassword(password)
    const [claimed] = await db
      .update(resetTokens)
      .set({ usedAt: date() })
      .where(and(eq(resetTokens.tokenHash, row.tokenHash), isNull(resetTokens.usedAt)))
      .returning({ userId: resetTokens.userId })
    if (!claimed) throw new Refused('invalid_token')
    await db
      .insert(credentials)
      .values({ userId: user.id, passwordHash: hash, changedAt: date() })
      .onConflictDoUpdate({ target: credentials.userId, set: { passwordHash: hash, changedAt: date() } })
    await revokeAll(user.id)
    return true
  }

  // Whether each user has a password and a second factor (for the administration).
  const usersStatus = async ({ ids }: { ids: string[] }) => {
    const out: Record<string, CredentialStatus> = Object.fromEntries(ids.map((id) => [id, { password: false, totp: false }]))
    if (!ids.length) return out
    const [withPassword, withTotp] = await Promise.all([
      db.select({ id: credentials.userId }).from(credentials).where(inArray(credentials.userId, ids)),
      db
        .select({ id: totp.userId })
        .from(totp)
        .where(and(inArray(totp.userId, ids), isNotNull(totp.confirmedAt))),
    ])
    for (const row of withPassword) out[row.id].password = true
    for (const row of withTotp) out[row.id].totp = true
    return out
  }

  // What the users service tells: a deleted user leaves nothing here; a disabled one's
  // sessions end; one who became an administrator without a second factor must set it up.
  const userDeleted = async (userId: string) => {
    await db.transaction(async (tx) => {
      for (const table of [credentials, totp, recoveryCodes, sessions, pendingLogins, resetTokens])
        await tx.delete(table).where(eq(table.userId, userId))
    })
  }
  const userChanged = async (userId: string) => {
    const user = await users.resolve(userId)
    if (!user || user.disabled_at) return void (await revokeAll(userId))
    if (isAdmin(user) && !(await confirmedTotp(userId)))
      await db
        .update(sessions)
        .set({ needsTotp: true })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
  }

  // What's no longer of use: old attempts, used or expired links and steps, ended sessions.
  const clean = async () => {
    await db.delete(loginAttempts).where(lt(loginAttempts.at, date(-DAY)))
    await db.delete(pendingLogins).where(lt(pendingLogins.expiresAt, date(-HOUR)))
    await db.delete(resetTokens).where(lt(resetTokens.expiresAt, date(-7 * DAY)))
    await db.delete(sessions).where(or(lt(sessions.expiresAt, date(-7 * DAY)), lt(sessions.revokedAt, date(-7 * DAY))))
  }

  return {
    status,
    login,
    loginTotp,
    session,
    logout,
    changePassword,
    totpBegin,
    totpConfirm,
    totpRemove,
    resetCreate,
    resetCheck,
    resetUse,
    usersStatus,
    userDeleted,
    userChanged,
    clean,
  }
}

export type Login = ReturnType<typeof createLogin>
