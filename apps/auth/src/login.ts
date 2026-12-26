// The login: passwords, the second step (TOTP or a recovery code), sessions, the first
// administrator, reset links and the limits on attempts. Who each user is (username, role,
// disabled) is the users service's: asked through `users`.
//
// Limits: twenty attempts a minute from one address; after five failures for a username in
// 15 minutes, a wait that doubles with each one (from 30 s, at most 15 minutes). The same
// answer whether the username exists or not, after the same work (a password is checked
// either way).

import { and, eq, isNull, sql } from 'drizzle-orm'
import type { AuthStatus, SessionInfo } from '@social-apis/contracts'
import type { AuthDatabase } from './db'
import { checkPassword, hashPassword, passwordProblem } from './passwords'
import { credentials, sessions } from './schema'
import { hashToken } from './secrets'
import { createLoginCore, MINUTE, Refused, type UsersLookup } from './loginCore'
import { createReauth, createSecondFactor } from './loginSecondFactor'
import { createResets } from './loginResets'
import { createSessions } from './loginSessions'
import { createPairing } from './loginPairing'
import { createSignIn } from './loginSignIn'
import { createUserEvents } from './loginUserEvents'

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
  const { date, findSession, revokeAll, sessionOrRefuse } = context

  const status = async (): Promise<AuthStatus> => {
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(credentials)
    return { setup_needed: total === 0 }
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

  return {
    ...createSecondFactor(context),
    ...createReauth(context),
    ...createResets(context),
    ...createSessions(context),
    ...createPairing(context),
    ...createSignIn(context),
    ...createUserEvents(context),
    status,
    session,
    logout,
    changePassword,
  }
}

export type Login = ReturnType<typeof createLogin>
