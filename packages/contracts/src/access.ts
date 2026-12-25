// What each service may publish and listen to on the bus: the NATS server's permissions are
// generated from this (scripts/nats-setup.ts), so a service can't speak for another, read
// another's answers or listen to what isn't for it. Anything not listed is refused.

import { BACKUP_SERVICE, GATEWAY, subjects, WATCHDOG } from './subjects'

export type BusAccess = {
  publish: string[]
  subscribe: string[]
  // Whether it answers requests (publishing to the asker's inbox only while it waits).
  respond: boolean
}

// A network's service, or any service with nothing more than the basics: its own subjects,
// its own inbox, and hearing that the watchdog started (to beat at once).
const basics = (service: string): BusAccess => ({
  publish: [subjects.ownSubjects(service)],
  subscribe: [`${subjects.inbox(service)}.>`, subjects.watchdogStarted],
  respond: false,
})

export const busAccess = (service: string): BusAccess => {
  const own = basics(service)
  if (service === GATEWAY) return { ...own, publish: [...own.publish, subjects.watchdogRequests, subjects.backupRequests] }
  if (service === BACKUP_SERVICE) return { ...own, subscribe: [...own.subscribe, subjects.backupRequests], respond: true }
  if (service === WATCHDOG)
    return { ...own, subscribe: [...own.subscribe, subjects.anyHeartbeat, subjects.watchdogRequests], respond: true }
  return own
}
