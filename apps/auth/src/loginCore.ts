// What every part of the login shares: the limits, the refusal, and the helpers that start,
// find and end sessions, count attempts and check a password or a code.

import { and, desc, eq, gt, gte, isNull, lt, ne, sql } from 'drizzle-orm'
import type { LoginError, NewSession, ResolvedUser, User } from '@social-apis/contracts'
import type { AuthDatabase } from './db'
import { checkPassword } from './passwords'
import { credentials, loginAttempts, recoveryCodes, sessions, totp } from './schema'
import { decrypt, hashToken, newToken } from './secrets'
import { verifyTotp } from './totp'

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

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
  pairingMs: 10 * MINUTE,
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

export const isAdmin = (user: { role: string }) => user.role === 'admin'
// What a recovery code is, however it was typed.
export const normalCode = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, '')
type LoginDeps = {
  db: AuthDatabase
  users: UsersLookup
  totpKey: Buffer
  // Someone's sessions just ended (the gateway forgets the ones it kept).
  revoked: (userId: string) => void
  now: () => number
}

// Sessions: starting one, finding the one of a token, ending all of someone's.
const sessionHelpers = ({ db, now, revoked }: LoginDeps) => {
  const date = (offsetMs = 0) => new Date(now() + offsetMs)

  const startSession = async ({
    user,
    amr,
    needsTotp,
    ip,
    agent,
  }: {
    user: ResolvedUser | User
    // How they proved who they are: pwd, otp…
    amr: string[]
    needsTotp: boolean
    ip: string
    agent: string
  }): Promise<NewSession> => {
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

  const revokeAll = async (userId: string, except?: string) => {
    await db
      .update(sessions)
      .set({ revokedAt: date() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), except ? ne(sessions.id, except) : undefined))
    revoked(userId)
  }

  const sessionOrRefuse = async (token: string) => {
    const row = await findSession(token)
    if (!row) throw new Refused('invalid_token')
    return row
  }

  return { date, startSession, findSession, revokeAll, sessionOrRefuse }
}

// Credentials: the limits on attempts, second-factor and recovery codes, a password checked again.
const credentialHelpers = ({ db, totpKey, now }: LoginDeps, date: (offsetMs?: number) => Date) => {
  const confirmedTotp = async (userId: string) => {
    const [row] = await db.select().from(totp).where(eq(totp.userId, userId)).limit(1)
    return row?.confirmedAt ? row : null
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

  // A password checked for someone already signed in (proving it again, turning something
  // off). Counted like a sign-in, so it can't be used to guess.
  const checkOwnPassword = async (userId: string, username: string, password: string, ip = '(session)') => {
    await checkLimits(username.toLowerCase(), ip)
    const [credential] = await db.select().from(credentials).where(eq(credentials.userId, userId)).limit(1)
    const ok = credential ? await checkPassword(password, credential.passwordHash) : false
    await attempt(username.toLowerCase(), ip, ok)
    if (!ok) throw new Refused('invalid_credentials')
  }

  return { confirmedTotp, checkLimits, attempt, useTotpCode, useRecoveryCode, checkOwnPassword }
}

export const createLoginCore = ({
  db,
  users,
  totpKey,
  revoked = () => {},
  now = () => Date.now(),
}: Omit<LoginDeps, 'revoked' | 'now'> & Partial<Pick<LoginDeps, 'revoked' | 'now'>>) => {
  const deps = { db, users, totpKey, revoked, now }
  const sessions = sessionHelpers(deps)
  return { ...deps, ...sessions, ...credentialHelpers(deps, sessions.date) }
}

// What every part of the login shares: its dependencies and the helpers above.
export type LoginContext = ReturnType<typeof createLoginCore>
