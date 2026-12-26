// What the users service tells (JetStream, so nothing is missed while the gateway is down):
// any change makes the current user be asked again; a deleted user's follows, history and
// accounts (DATA_DIR) go. Safe to get the same event twice.

import { forgetUserAccounts } from '@social-apis/accounts'
import { parseUserEvent, subjects } from '@social-apis/contracts'
import { databaseConfigured, forgetUserData } from '@social-apis/db'
import { consumeEvents, type Bus } from '@social-apis/service-kit'
import { forgetCurrentUser } from './auth'
import { currentDatabase } from './library'
import { log } from '@social-apis/runtime'

export const handleUserEvent = async (data: unknown) => {
  const event = parseUserEvent(data)
  // Not one we understand (malformed, a newer version): dropped, not retried for ever.
  if (!event) return
  forgetCurrentUser()
  if (event.kind !== 'user-deleted') return
  if (databaseConfigured()) {
    const db = currentDatabase()
    // Not connected yet: it comes back later.
    if (!db) throw new Error('The database is not connected yet')
    await forgetUserData(db, event.id)
  }
  forgetUserAccounts(event.id)
  log.info('User deleted: their follows, history and accounts removed', { user: event.id })
}

export const startUserEvents = (bus: Pick<Bus, 'service' | 'connection'>) =>
  consumeEvents(bus, subjects.userEvents, (_subject, data) => handleUserEvent(data))
