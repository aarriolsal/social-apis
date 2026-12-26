// The second factor (TOTP) of the login: setting it up, removing it, and proving who one is
// again (password and code) before something dangerous.

import { and, eq, isNull, ne } from 'drizzle-orm'
import { recoveryCodes, sessions, totp } from './schema'
import { decrypt, encrypt, hashToken } from './secrets'
import { base32, newTotpSecret, otpauthUri, verifyTotp } from './totp'
import { LIMITS, Refused, isAdmin, normalCode, type LoginContext } from './loginCore'

export const createSecondFactor = ({ db, users, totpKey, now, date, confirmedTotp, revokeAll, sessionOrRefuse }: LoginContext) => {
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

  return { totpBegin, totpConfirm, totpRemove }
}

// Proving who one is again (password, and code if they have one): to turn the second factor
// off, and before something dangerous.
export const createReauth = ({ db, users, date, confirmedTotp, useTotpCode, sessionOrRefuse, checkOwnPassword }: LoginContext) => {
  // One's own second factor off: password and a code. Administrators can't (it's required).
  const totpDisable = async ({ token, password, code }: { token: string; password: string; code: string }) => {
    const row = await sessionOrRefuse(token)
    const user = await users.resolve(row.userId)
    if (!user) throw new Refused('not_found')
    if (isAdmin(user)) throw new Refused('totp_required')
    if (!(await confirmedTotp(row.userId))) throw new Refused('totp_missing')
    await checkOwnPassword(user.id, user.username, password)
    if (!(await useTotpCode(row.userId, code))) throw new Refused('invalid_code')
    await db.delete(totp).where(eq(totp.userId, row.userId))
    await db.delete(recoveryCodes).where(eq(recoveryCodes.userId, row.userId))
    await db
      .update(sessions)
      .set({ amr: ['pwd'] })
      .where(eq(sessions.id, row.id))
    return true
  }

  // Proving who one is again (for what's dangerous, within 10 minutes): the password, and a
  // code if they have a second factor.
  const confirm = async ({ token, password, code }: { token: string; password: string; code?: string }) => {
    const row = await sessionOrRefuse(token)
    const user = await users.resolve(row.userId)
    if (!user) throw new Refused('not_found')
    await checkOwnPassword(user.id, user.username, password)
    if (await confirmedTotp(row.userId)) {
      if (!code) throw new Refused('invalid_code')
      if (!(await useTotpCode(row.userId, code))) throw new Refused('invalid_code')
    }
    await db.update(sessions).set({ reauthAt: date() }).where(eq(sessions.id, row.id))
    return true
  }

  return { totpDisable, confirm }
}
