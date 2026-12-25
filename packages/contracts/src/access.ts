// What each service may publish and listen to on the bus: the NATS server's permissions are
// generated from this (scripts/nats-setup.ts), so a service can't speak for another, read
// another's answers or listen to what isn't for it. Anything not listed is refused.

import { AUTH_SERVICE, BACKUP_SERVICE, GATEWAY, subjects, USERS_SERVICE, WATCHDOG } from './subjects'
import { EVENTS_STREAM } from './users'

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

// JetStream (the events that must not be lost): its API is subjects too, so the same rules
// apply. Whoever uses the stream may make sure it exists (always with the same configuration,
// contracts' EVENTS_STREAM_CONFIG); a consumer may only create and read its own consumer,
// named after it, and acknowledge what it got; a producer publishes only its own events.
const streamUser = [`$JS.API.INFO`, `$JS.API.STREAM.INFO.${EVENTS_STREAM}`, `$JS.API.STREAM.CREATE.${EVENTS_STREAM}`]
export const eventConsumer = (service: string) => [
  ...streamUser,
  `$JS.API.CONSUMER.CREATE.${EVENTS_STREAM}.${service}`,
  `$JS.API.CONSUMER.CREATE.${EVENTS_STREAM}.${service}.>`,
  `$JS.API.CONSUMER.DURABLE.CREATE.${EVENTS_STREAM}.${service}`,
  `$JS.API.CONSUMER.INFO.${EVENTS_STREAM}.${service}`,
  `$JS.API.CONSUMER.MSG.NEXT.${EVENTS_STREAM}.${service}`,
  `$JS.ACK.${EVENTS_STREAM}.${service}.>`,
]
const merge = (...lists: string[][]) => [...new Set(lists.flat())]

export const busAccess = (service: string): BusAccess => {
  const own = basics(service)
  if (service === GATEWAY)
    return {
      ...own,
      publish: merge(
        own.publish,
        [subjects.watchdogRequests, subjects.backupRequests, subjects.authToken(GATEWAY), subjects.usersRequests, subjects.loginRequests],
        eventConsumer(GATEWAY),
      ),
      // The heartbeats too: the services with routes say so there (contracts/registry.ts).
      subscribe: [...own.subscribe, subjects.sessionsRevoked, subjects.anyHeartbeat],
    }
  if (service === USERS_SERVICE)
    return {
      ...own,
      publish: merge(own.publish, [subjects.userEvents], streamUser),
      subscribe: [...own.subscribe, subjects.usersRequests],
      respond: true,
    }
  if (service === AUTH_SERVICE)
    return {
      ...own,
      // Who someone is (by username, to sign in; by id) and what happens to the users (a
      // deleted or disabled one's sessions go).
      publish: merge(own.publish, [subjects.usersRequest('lookup'), subjects.usersRequest('resolve')], eventConsumer(AUTH_SERVICE)),
      subscribe: [...own.subscribe, subjects.authTokenRequests, subjects.authKeysRequest, subjects.loginRequests],
      respond: true,
    }
  if (service === BACKUP_SERVICE) return { ...own, subscribe: [...own.subscribe, subjects.backupRequests], respond: true }
  if (service === WATCHDOG)
    return { ...own, subscribe: [...own.subscribe, subjects.anyHeartbeat, subjects.watchdogRequests], respond: true }
  return own
}
