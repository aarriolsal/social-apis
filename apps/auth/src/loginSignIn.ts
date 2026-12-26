// Signing in: the password, then the second step (a TOTP code or a recovery code) for whoever
// has one. The limits on attempts are loginCore's.

import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import type { LoginResult } from '@social-apis/contracts'
import { checkNothing, checkPassword } from './passwords'
import { credentials, pendingLogins } from './schema'
import { hashToken, newToken } from './secrets'
import { isAdmin, LIMITS, Refused, type LoginContext } from './loginCore'

export const createSignIn = ({
  db,
  users,
  date,
  startSession,
  confirmedTotp,
  checkLimits,
  attempt,
  useTotpCode,
  useRecoveryCode,
}: LoginContext) => {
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

  return { login, loginTotp }
}
