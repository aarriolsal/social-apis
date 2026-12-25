// The watchdog on the bus: listens to every heartbeat and answers «how is everything». It
// only watches and tells: restarting is Docker's job (healthchecks and `restart:`), and the
// watchdog never gets the Docker socket, which would be the whole server.

import { heartbeatService, parseHeartbeat, subjects } from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import { createTracker, type Tracker } from './tracker'

export const watch = (bus: Pick<Bus, 'subscribe' | 'publish' | 'onConnect'>, tracker: Tracker = createTracker()) => {
  const stopHeartbeats = bus.subscribe(subjects.anyHeartbeat, ({ subject, data }) => {
    const beat = parseHeartbeat(data)
    // A beat must come from the service it names: the subject is what the server's permissions
    // checked (each service may only publish under its own name), the body isn't.
    if (!beat || heartbeatService(subject) !== beat.service) return
    tracker.beat(beat)
  })
  const stopRequests = bus.subscribe(subjects.watchdogStatus, ({ respond }) => respond(tracker.status()))
  // Every service beats at once on hearing this, so a watchdog just started (or back on the
  // bus) knows them all in a moment, not after a whole interval.
  bus.onConnect(() => bus.publish(subjects.watchdogStarted, { at: new Date().toISOString() }))
  // Beats that stopped coming are noticed even if nobody asks.
  const timer = setInterval(tracker.tick, 5000)
  return () => {
    clearInterval(timer)
    stopHeartbeats()
    stopRequests()
  }
}
