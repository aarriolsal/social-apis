// What every part of the administration shares: who may use it (AdminEnv) and the audit log
// every change is written down in.

import type { Context } from 'hono'
import { recordAudit } from '@social-apis/db'
import { errorMessage } from '@social-apis/runtime'
import type { AuthEnv } from './auth'

export type AdminEnv = AuthEnv

// Runs a change and writes down who did it and whether it worked. `details`: what tells the
// change apart (never secrets). A result that's a string is a refusal ('last_admin'…): written
// down as not done, with it.
export const audited = async <T>(
  context: Context<AdminEnv>,
  { action, target, details }: { action: string; target?: string | null; details?: Record<string, unknown> },
  run: () => Promise<T>,
): Promise<T> => {
  const entry = { user: context.get('user'), action, target, details }
  try {
    const result = await run()
    const refused = typeof result === 'string'
    await recordAudit(context.get('db'), { ...entry, details: refused ? { ...details, refused: result } : details, ok: !refused })
    return result
  } catch (error) {
    await recordAudit(context.get('db'), {
      ...entry,
      details: { ...details, error: errorMessage(error) },
      ok: false,
    })
    throw error
  }
}

// A text the web sent, trimmed; null if empty or longer than `max`.
export const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null
