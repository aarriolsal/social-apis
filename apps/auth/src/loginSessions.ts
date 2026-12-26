// A user's sessions: the list of where they are signed in, and ending some or all of them.

import { and, desc, eq, gt, isNull } from 'drizzle-orm'
import type { SessionSummary } from '@social-apis/contracts'
import { sessions } from './schema'
import { LIMITS, Refused, type LoginContext } from './loginCore'

export const createSessions = ({ db, revoked, now, date, revokeAll, sessionOrRefuse }: LoginContext) => {
  // «Your sessions»: the ones still good, the newest first.
  const sessionsList = async ({ token }: { token: string }): Promise<SessionSummary[]> => {
    const row = await sessionOrRefuse(token)
    const rows = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.userId, row.userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, date())))
      .orderBy(desc(sessions.lastUsedAt))
    return rows
      .filter((each) => now() - each.lastUsedAt.getTime() <= LIMITS.idleMs)
      .map((each) => ({
        id: each.id,
        amr: each.amr,
        ip: each.ip,
        agent: each.agent,
        created_at: each.createdAt.toISOString(),
        last_used_at: each.lastUsedAt.toISOString(),
        expires_at: each.expiresAt.toISOString(),
        current: each.id === row.id,
      }))
  }

  const sessionsRevoke = async ({ token, id, others }: { token: string; id?: string; others?: true }) => {
    const row = await sessionOrRefuse(token)
    if (others) await revokeAll(row.userId, row.id)
    else {
      const [ended] = await db
        .update(sessions)
        .set({ revokedAt: date() })
        .where(and(eq(sessions.id, id ?? ''), eq(sessions.userId, row.userId), isNull(sessions.revokedAt)))
        .returning({ id: sessions.id })
      if (!ended) throw new Refused('not_found')
      revoked(row.userId)
    }
    return true
  }

  const sessionsRevokeUser = async ({ user_id }: { user_id: string }) => {
    await revokeAll(user_id)
    return true
  }

  return { sessionsList, sessionsRevoke, sessionsRevokeUser }
}
