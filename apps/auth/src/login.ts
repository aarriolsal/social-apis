// The login: passwords, the second step (TOTP or a recovery code), sessions, the first
// administrator, reset links and the limits on attempts. Who each user is (username, role,
// disabled) is the users service's: asked through `users`.
//
// Limits: twenty attempts a minute from one address; after five failures for a username in
// 15 minutes, a wait that doubles with each one (from 30 s, at most 15 minutes). The same
// answer whether the username exists or not, after the same work (a password is checked
// either way).

import { and, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm'
import type { AuthStatus, CredentialStatus, LoginResult, SessionInfo } from '@social-apis/contracts'
import type { AuthDatabase } from './db'
import { checkNothing, checkPassword, hashPassword, passwordProblem } from './passwords'
import {
  credentials,
  extensionTokens,
  loginAttempts,
  pairingCodes,
  pendingLogins,
  recoveryCodes,
  resetTokens,
  sessions,
  totp,
} from './schema'
import { hashToken, newToken } from './secrets'
import { createLoginCore, DAY, HOUR, isAdmin, LIMITS, MINUTE, Refused, type UsersLookup } from './loginCore'
import { createReauth, createSecondFactor } from './loginSecondFactor'
import { createResets } from './loginResets'
import { createSessions } from './loginSessions'
import { createPairing } from './loginPairing'

export { LIMITS, Refused, type UsersLookup } from './loginCore'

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
  const context = createLoginCore({ db, users, totpKey, revoked, now })
  const { date, startSession, findSession, confirmedTotp, revokeAll, checkLimits, attempt, useTotpCode, useRecoveryCode, sessionOrRefuse } =
    context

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
    return { kind: 'session', session: await startSession({ user, amr: ['pwd'], needsTotp: isAdmin(user), ip, agent }) }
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
    return startSession({ user, amr: ['pwd', 'otp'], needsTotp: false, ip, agent })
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
      reauth_at: row.reauthAt?.toISOString() ?? null,
    }
  }

  const logout = async ({ token }: { token: string }) => {
    const [row] = await db
      .update(sessions)
      .set({ revokedAt: date() })
      .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt)))
      .returning({ userId: sessions.userId })
    if (row) revoked(row.userId)
    return true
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
      for (const table of [credentials, totp, recoveryCodes, sessions, pendingLogins, resetTokens, pairingCodes, extensionTokens])
        await tx.delete(table).where(eq(table.userId, userId))
    })
    revoked(userId)
  }

  const userChanged = async (userId: string) => {
    const user = await users.resolve(userId)
    if (!user || user.disabled_at) {
      await revokeAll(userId)
      return
    }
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
    await db.delete(pairingCodes).where(lt(pairingCodes.expiresAt, date(-HOUR)))
    await db.delete(extensionTokens).where(lt(extensionTokens.revokedAt, date(-7 * DAY)))
    await db.delete(resetTokens).where(lt(resetTokens.expiresAt, date(-7 * DAY)))
    await db.delete(sessions).where(or(lt(sessions.expiresAt, date(-7 * DAY)), lt(sessions.revokedAt, date(-7 * DAY))))
  }

  return {
    ...createSecondFactor(context),
    ...createReauth(context),
    ...createResets(context),
    ...createSessions(context),
    ...createPairing(context),
    status,
    login,
    loginTotp,
    session,
    logout,
    changePassword,
    usersStatus,
    userDeleted,
    userChanged,
    clean,
  }
}

export type Login = ReturnType<typeof createLogin>
