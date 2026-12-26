// Sends the outbox's events, oldest first, each until JetStream has it (by its id, so one sent
// twice after a failure is kept once). Woken after every change and every few seconds; what
// was sent a week ago is cleared.

import { asc, isNull, lt, and, isNotNull, eq } from 'drizzle-orm'
import type { UsersDatabase } from './db'
import { outbox } from './schema'
import { log } from '@social-apis/runtime'

export type Publish = (subject: string, payload: unknown, id: string) => Promise<void>

const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export const createOutbox = ({ db, publish, everyMs = 5000 }: { db: UsersDatabase; publish: Publish; everyMs?: number }) => {
  let running: Promise<number> | null = null
  let again = false
  let failing = false

  // Sends what's pending; how many went. One run at a time (a wake-up during one runs again).
  const flush = (): Promise<number> => {
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      let sent = 0
      try {
        do {
          again = false
          const pending = await db.select().from(outbox).where(isNull(outbox.sentAt)).orderBy(asc(outbox.id)).limit(100)
          for (const row of pending) {
            await publish(row.subject, row.payload, `users-${row.id}`)
            await db.update(outbox).set({ sentAt: new Date() }).where(eq(outbox.id, row.id))
            sent++
          }
          if (pending.length === 100) again = true
        } while (again)
        if (failing) log.info('Outbox: sending again')
        failing = false
      } catch (error) {
        // Left for the next run, in order.
        if (!failing) log.error('Outbox: could not send; trying again in a while', { error })
        failing = true
      } finally {
        running = null
      }
      return sent
    })()
    return running
  }

  const clear = () => db.delete(outbox).where(and(isNotNull(outbox.sentAt), lt(outbox.sentAt, new Date(Date.now() - WEEK_MS))))

  const timer = setInterval(() => void flush(), everyMs)
  const cleaner = setInterval(
    () => void clear().catch((error: unknown) => log.warn('Outbox: could not clear sent events', { error })),
    60 * 60 * 1000,
  )
  return {
    wake: () => void flush(),
    flush,
    // Whether the last run could send (undefined: none yet).
    healthy: () => !failing,
    stop: () => {
      clearInterval(timer)
      clearInterval(cleaner)
    },
  }
}
