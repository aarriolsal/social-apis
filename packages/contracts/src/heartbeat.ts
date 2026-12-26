// The heartbeat: what every service says about itself every few seconds. Version 1.

import { isOneOf } from '@social-apis/core'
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
  typeof value.port === 'number' &&
  Number.isInteger(value.port) &&
  value.port > 0 &&
  value.port < 65536 &&
  (value.permission === null || (typeof value.permission === 'string' && /^[a-z][a-z0-9.*-]{0,59}$/.test(value.permission)))

const MAX_CHECKS = 20

const isChecks = (value: unknown): value is Checks =>
  isObject(value) &&
  Object.keys(value).length <= MAX_CHECKS &&
  Object.entries(value).every(([name, ok]) => /^[a-z][a-z0-9-]{0,31}$/.test(name) && typeof ok === 'boolean')

const isInterval = (value: unknown): value is number => isCount(value) && value >= 1000 && value <= 300_000

const isMemory = (value: unknown): value is Heartbeat['memory'] => isObject(value) && isCount(value.rss) && isCount(value.heap)

// Who sends it and since when: the part every heartbeat has.
const isIdentity = (
  value: Record<string, unknown>,
): value is Record<string, unknown> & Pick<Heartbeat, 'service' | 'instance' | 'version' | 'state' | 'started_at' | 'at'> =>
  isServiceName(value.service) &&
  isText(value.instance, 100) &&
  isText(value.version, 60) &&
  isOneOf(HEARTBEAT_STATES, value.state) &&
  isDate(value.started_at) &&
  isDate(value.at)

// A heartbeat as it came from the bus, or null if it isn't a valid one.
export const parseHeartbeat = (value: unknown): Heartbeat | null => {
  if (!isObject(value) || value.v !== HEARTBEAT_VERSION || !isIdentity(value)) return null
  const { service, instance, state, version, started_at, at, interval_ms, memory, checks, http } = value
  if (!isInterval(interval_ms) || !isMemory(memory) || !isChecks(checks)) return null
  if (http !== undefined && !isServiceHttp(http)) return null
  return {
    v: HEARTBEAT_VERSION,
    service,
    instance,
    state,
    version,
    started_at,
    at,
    interval_ms,
    memory: { rss: memory.rss, heap: memory.heap },
    checks,
    ...(http === undefined ? {} : { http: { port: http.port, permission: http.permission } }),
  }
}
