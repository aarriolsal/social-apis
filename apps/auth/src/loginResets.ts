// Reset links: a one-time link to choose a password (a new user, a forgotten one), made by an
// administrator or by apps/auth/src/reset.ts.

import { and, eq, gt, isNull } from 'drizzle-orm'
import { hashPassword, passwordProblem } from './passwords'
import { credentials, resetTokens } from './schema'
import { hashToken, newToken } from './secrets'
import { LIMITS, Refused, type LoginContext } from './loginCore'

export const createResets = ({ db, users, date, revokeAll }: LoginContext) => {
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

  return { resetCreate, resetCheck, resetUse }
}
