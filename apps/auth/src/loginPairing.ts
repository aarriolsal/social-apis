// Pairing the browser extension: a short code shown in the app, used once by the extension
// for a token (ext_…) that only sends sessions; the list of extensions and revoking them.

import { and, desc, eq, gt, isNull } from 'drizzle-orm'
import type { ExtensionSummary } from '@social-apis/contracts'
import { extensionTokens, pairingCodes } from './schema'
import { hashToken, newToken } from './secrets'
import { MINUTE, LIMITS, Refused, type LoginContext } from './loginCore'

export const createPairing = ({ db, users, revoked, now, date, checkLimits, attempt, sessionOrRefuse }: LoginContext) => {
  // A code to pair the extension: shown in the profile, typed in the extension.
  const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

  const normalPairing = (code: string) => code.toUpperCase().replace('-', '')

  const pairCreate = async ({ token }: { token: string }) => {
    const row = await sessionOrRefuse(token)
    const bytes = crypto.getRandomValues(new Uint8Array(8))
    const raw = [...bytes].map((byte) => PAIRING_ALPHABET[byte % PAIRING_ALPHABET.length]).join('')
    const expiresAt = date(LIMITS.pairingMs)
    await db.insert(pairingCodes).values({ codeHash: hashToken(raw), userId: row.userId, expiresAt })
    return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expires_at: expiresAt.toISOString() }
  }

  // The extension trades the code for its token (once). Attempts are limited like a sign-in:
  // 31^8 codes, alive 10 minutes, at most 20 tries a minute.
  const pairUse = async ({ code, ip, agent }: { code: string; ip: string; agent: string }) => {
    await checkLimits('(pairing)', ip)
    const [claimed] = await db
      .update(pairingCodes)
      .set({ usedAt: date() })
      .where(
        and(eq(pairingCodes.codeHash, hashToken(normalPairing(code))), isNull(pairingCodes.usedAt), gt(pairingCodes.expiresAt, date())),
      )
      .returning({ userId: pairingCodes.userId })
    await attempt('(pairing)', ip, Boolean(claimed))
    if (!claimed) throw new Refused('invalid_code')
    const user = await users.resolve(claimed.userId)
    if (!user || user.disabled_at) throw new Refused('invalid_code')
    const token = `ext_${newToken()}`
    await db.insert(extensionTokens).values({ tokenHash: hashToken(token), userId: user.id, agent, createdAt: date(), lastUsedAt: date() })
    return { token, user_id: user.id, username: user.username }
  }

  // Whose an extension's token is. Its last use is written at most once a minute.
  const extension = async ({ token }: { token: string }) => {
    const [row] = await db
      .select()
      .from(extensionTokens)
      .where(and(eq(extensionTokens.tokenHash, hashToken(token)), isNull(extensionTokens.revokedAt)))
      .limit(1)
    if (!row) return null
    if (now() - row.lastUsedAt.getTime() > MINUTE)
      await db.update(extensionTokens).set({ lastUsedAt: date() }).where(eq(extensionTokens.id, row.id))
    return { id: row.id, user_id: row.userId }
  }

  const extensionsList = async ({ token }: { token: string }): Promise<ExtensionSummary[]> => {
    const row = await sessionOrRefuse(token)
    const rows = await db
      .select()
      .from(extensionTokens)
      .where(and(eq(extensionTokens.userId, row.userId), isNull(extensionTokens.revokedAt)))
      .orderBy(desc(extensionTokens.createdAt))
    return rows.map((each) => ({
      id: each.id,
      agent: each.agent,
      created_at: each.createdAt.toISOString(),
      last_used_at: each.lastUsedAt.toISOString(),
    }))
  }

  const extensionRevoke = async ({ token, id }: { token: string; id: string }) => {
    const row = await sessionOrRefuse(token)
    const [ended] = await db
      .update(extensionTokens)
      .set({ revokedAt: date() })
      .where(and(eq(extensionTokens.id, id), eq(extensionTokens.userId, row.userId), isNull(extensionTokens.revokedAt)))
      .returning({ id: extensionTokens.id })
    if (!ended) throw new Refused('not_found')
    revoked(row.userId)
    return true
  }

  return { pairCreate, pairUse, extension, extensionsList, extensionRevoke }
}
