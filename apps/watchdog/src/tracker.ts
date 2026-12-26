// What the watchdog knows: the last heartbeat of every copy of every service, the state that
// follows from it and what changed. Pure (the time comes from `now`), so it's tested with a
// fake clock. Times are the watchdog's own, when each beat arrived: a service whose clock is
// off isn't taken for dead.

import {
  WATCHDOG_VERSION,
  type Heartbeat,
  type InstanceStatus,
  type ServiceState,
  type ServiceStatus,
  type WatchdogEvent,
  type WatchdogEventKind,
  type WatchdogStatus,
} from '@social-apis/contracts'

// Late after missing two beats, down after missing three (10 s apart: down in 30 s).
export const LATE_AFTER_BEATS = 2
export const DOWN_AFTER_BEATS = 3

type Instance = { beat: Heartbeat; seenAt: number; state: ServiceState; since: number }

export const instanceState = (beat: Heartbeat, seenAt: number, now: number): ServiceState => {
  if (beat.state === 'stopping') return 'stopped'
  const age = now - seenAt
  if (age > beat.interval_ms * DOWN_AFTER_BEATS) return 'down'
  if (age > beat.interval_ms * LATE_AFTER_BEATS) return 'late'
  return Object.values(beat.checks).every(Boolean) ? 'ok' : 'degraded'
}

// A service's state from its copies': ok if all are, degraded if only some work, and when
// none works, late, down or stopped (late first: it may still come back). A copy stopped on
// purpose (replaced on a redeploy, a replica removed) isn't a failure while others run.
export const serviceState = (all: ServiceState[]): ServiceState => {
  const states = all.filter((state) => state !== 'stopped')
  if (!states.length) return 'stopped'
  if (states.every((state) => state === 'ok')) return 'ok'
  if (states.some((state) => state === 'ok' || state === 'degraded')) return 'degraded'
  return states.includes('late') ? 'late' : 'down'
}

const failing = (beat: Heartbeat) =>
  Object.entries(beat.checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name)

// The event a change of state is (none if it isn't worth one).
const eventFor = (from: ServiceState, to: ServiceState): WatchdogEventKind | null => {
  if (from === to) return null
  if (to === 'ok') return from === 'stopped' ? 'up' : 'recovered'
  if (to === 'degraded') return from === 'stopped' ? 'up' : 'degraded'
  return to
}

// What a heartbeat tells, compared with the copy's previous one (none: it's new).
const eventsOnBeat = (previous: Instance | undefined, beat: Heartbeat, state: ServiceState): WatchdogEventKind[] => {
  const andDegraded = state === 'degraded' ? (['degraded'] as const) : []
  if (!previous) return [state === 'stopped' ? 'stopped' : 'up', ...andDegraded]
  // The same copy started again: restarted (on purpose or after a crash).
  if (previous.beat.started_at !== beat.started_at && beat.state === 'running') return ['restarted', ...andDegraded]
  const kind = eventFor(previous.state, state)
  if (kind) return [kind]
  // Another check failing while already degraded is also worth saying.
  return state === 'degraded' && failing(beat).join() !== failing(previous.beat).join() ? ['degraded'] : []
}

const toInstanceStatus = (instance: Instance): InstanceStatus => ({
  instance: instance.beat.instance,
  state: instance.state,
  version: instance.beat.version,
  started_at: instance.beat.started_at,
  last_seen: new Date(instance.seenAt).toISOString(),
  memory: instance.beat.memory,
  checks: instance.beat.checks,
})

export const createTracker = ({
  now = () => Date.now(),
  maxEvents = 100,
  // A copy that stopped or went down is forgotten after this (a replica removed, a renamed
  // container); until then it's shown as it is.
  forgetAfterMs = 10 * 60_000,
}: { now?: () => number; maxEvents?: number; forgetAfterMs?: number } = {}) => {
  const startedAt = now()
  const services = new Map<string, Map<string, Instance>>()
  const serviceSince = new Map<string, { state: ServiceState; since: number }>()
  const events: WatchdogEvent[] = []

  const record = (at: number, beat: Heartbeat, kind: WatchdogEventKind) => {
    const event: WatchdogEvent = { at: new Date(at).toISOString(), service: beat.service, instance: beat.instance, kind }
    if (kind === 'degraded') event.failing = failing(beat)
    events.unshift(event)
    events.length = Math.min(events.length, maxEvents)
  }

  const settle = (service: string, at: number) => {
    const instances = services.get(service)
    if (!instances?.size) {
      services.delete(service)
      serviceSince.delete(service)
      return
    }
    const state = serviceState([...instances.values()].map((instance) => instance.state))
    const current = serviceSince.get(service)
    if (current?.state !== state) serviceSince.set(service, { state, since: at })
  }

  const beat = (beat: Heartbeat) => {
    const at = now()
    const instances = services.get(beat.service) ?? new Map<string, Instance>()
    services.set(beat.service, instances)
    const previous = instances.get(beat.instance)
    const state = instanceState(beat, at, at)
    for (const kind of eventsOnBeat(previous, beat, state)) record(at, beat, kind)
    const since = previous && previous.state === state ? previous.since : at
    instances.set(beat.instance, { beat, seenAt: at, state, since })
    settle(beat.service, at)
  }

  // What time alone changes: beats that stopped coming.
  const tick = () => {
    const at = now()
    for (const [service, instances] of services) {
      for (const [id, instance] of instances) {
        const state = instanceState(instance.beat, instance.seenAt, at)
        if (state !== instance.state) {
          const kind = eventFor(instance.state, state)
          if (kind) record(at, instance.beat, kind)
          instances.set(id, { ...instance, state, since: at })
        } else if ((state === 'down' || state === 'stopped') && at - instance.since > forgetAfterMs) {
          instances.delete(id)
        }
      }
      settle(service, at)
    }
  }

  const status = (): WatchdogStatus => {
    tick()
    const list: ServiceStatus[] = [...services.entries()]
      .map(([service, instances]) => ({
        service,
        // Every service with instances has its state (set on the same tick); unknown otherwise.
        state: serviceSince.get(service)?.state ?? 'down',
        since: new Date(serviceSince.get(service)?.since ?? 0).toISOString(),
        instances: [...instances.values()].map(toInstanceStatus),
      }))
      .sort((a, b) => a.service.localeCompare(b.service))
    return {
      v: WATCHDOG_VERSION,
      at: new Date(now()).toISOString(),
      started_at: new Date(startedAt).toISOString(),
      services: list,
      events: [...events],
    }
  }

  return { beat, tick, status }
}

export type Tracker = ReturnType<typeof createTracker>
