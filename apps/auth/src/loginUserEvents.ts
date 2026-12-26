// What the login hears of the users service (deleted, changed), what the administration asks
// of it (who has a password and a second factor) and the cleaning of what's no longer of use.

import { and, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm'
import type { CredentialStatus } from '@social-apis/contracts'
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
import { DAY, HOUR, isAdmin, type LoginContext } from './loginCore'

export const createUserEvents = ({ db, users, revoked, date, revokeAll, confirmedTotp }: LoginContext) => {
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

  return { usersStatus, userDeleted, userChanged, clean }
}
