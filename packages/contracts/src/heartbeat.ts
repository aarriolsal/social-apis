// The heartbeat: what every service says about itself every few seconds. Version 1.

import { isServiceName } from './subjects'
import { isCount, isDate, isObject, isText } from './validate'

export const HEARTBEAT_VERSION = 1
export const HEARTBEAT_INTERVAL_MS = 10_000

// `running`: working; `stopping`: its last beat, shutting down on purpose (not a crash).
export const HEARTBEAT_STATES = ['running', 'stopping'] as const
export type HeartbeatState = (typeof HEARTBEAT_STATES)[number]

// What each service checks of what it depends on (its database…): true if it works.
export type Checks = Record<string, boolean>

export type Heartbeat = {
  v: typeof HEARTBEAT_VERSION
  service: string
  // Which copy of the service (its container): several can run at once.
  instance: string
  state: HeartbeatState
  version: string
  started_at: string
  at: string
  interval_ms: number
  memory: { rss: number; heap: number }
  checks: Checks
  // A service with HTTP routes (/api/<service>/…): its port, and the permission they need
  // (null: anyone signed in). The gateway forwards to it (contracts/registry.ts).
  http?: ServiceHttp
}

export type ServiceHttp = { port: number; permission: string | null }

const isServiceHttp = (value: unknown): value is ServiceHttp =>
  isObject(value) &&
  Number.isInteger(value.port) &&
  (value.port as number) > 0 &&
  (value.port as number) < 65536 &&
  (value.permission === null || (typeof value.permission === 'string' && /^[a-z][a-z0-9.*-]{0,59}$/.test(value.permission)))

const MAX_CHECKS = 20

const isChecks = (value: unknown): value is Checks =>
  isObject(value) &&
  Object.keys(value).length <= MAX_CHECKS &&
  Object.entries(value).every(([name, ok]) => /^[a-z][a-z0-9-]{0,31}$/.test(name) && typeof ok === 'boolean')

// A heartbeat as it came from the bus, or null if it isn't a valid one.
export const parseHeartbeat = (value: unknown): Heartbeat | null => {
  if (!isObject(value) || value.v !== HEARTBEAT_VERSION) return null
  const { service, instance, state, version, started_at, at, interval_ms, memory, checks, http } = value
  if (!isServiceName(service) || !isText(instance, 100) || !isText(version, 60)) return null
  if (!HEARTBEAT_STATES.includes(state as HeartbeatState)) return null
  if (!isDate(started_at) || !isDate(at)) return null
  if (!isCount(interval_ms) || interval_ms < 1000 || interval_ms > 300_000) return null
  if (!isObject(memory) || !isCount(memory.rss) || !isCount(memory.heap)) return null
  if (!isChecks(checks)) return null
  if (http !== undefined && !isServiceHttp(http)) return null
  return {
    v: HEARTBEAT_VERSION,
    service,
    instance,
    state: state as HeartbeatState,
    version,
    started_at,
    at,
    interval_ms,
    memory: { rss: memory.rss, heap: memory.heap },
    checks,
    ...(http === undefined ? {} : { http: { port: (http as ServiceHttp).port, permission: (http as ServiceHttp).permission } }),
  }
}
