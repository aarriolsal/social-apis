// What each service may publish and listen to on the bus: the NATS server's permissions are
// generated from this (scripts/nats-setup.ts), so a service can't speak for another, read
// another's answers or listen to what isn't for it. Anything not listed is refused.

import { AUTH_SERVICE, BACKUP_SERVICE, GATEWAY, subjects, WATCHDOG } from './subjects'

export type BusAccess = {
  publish: string[]
  subscribe: string[]
  // Whether it answers requests (publishing to the asker's inbox only while it waits).
  respond: boolean
}

// A network's service, or any service with nothing more than the basics: its own subjects,
// its own inbox, hearing that the watchdog started (to beat at once), and the auth service's
// public keys (to check the tokens it's shown).
const basics = (service: string): BusAccess => ({
  publish: [subjects.ownSubjects(service), subjects.authKeysRequest],
  subscribe: [`${subjects.inbox(service)}.>`, subjects.watchdogStarted, subjects.authKeys],
  respond: false,
})

// The services that may ask the auth service for tokens to call others (each only on its own
// subject, so the auth service knows who asks), and those no token is ever made for.
export const TOKEN_REQUESTERS: readonly string[] = [GATEWAY]
export const mayHaveToken = (requester: string, audience: string) =>
  TOKEN_REQUESTERS.includes(requester) && audience !== requester && audience !== AUTH_SERVICE && audience !== GATEWAY

export const busAccess = (service: string): BusAccess => {
  const own = basics(service)
  if (service === GATEWAY)
    return { ...own, publish: [...own.publish, subjects.watchdogRequests, subjects.backupRequests, subjects.authToken(GATEWAY)] }
  if (service === AUTH_SERVICE)
    return { ...own, subscribe: [...own.subscribe, subjects.authTokenRequests, subjects.authKeysRequest], respond: true }
  if (service === BACKUP_SERVICE) return { ...own, subscribe: [...own.subscribe, subjects.backupRequests], respond: true }
  if (service === WATCHDOG)
    return { ...own, subscribe: [...own.subscribe, subjects.anyHeartbeat, subjects.watchdogRequests], respond: true }
  return own
}
