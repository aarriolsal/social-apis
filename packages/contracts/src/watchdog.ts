// The watchdog's answer to `rpc.watchdog.status`: how each service is and what changed
// lately. Version 1.

import type { Checks } from './heartbeat'
import { isOneOf } from '@social-apis/core'
import { isServiceName } from './subjects'
import { isCount, isDate, isObject, isText } from './validate'

export const WATCHDOG_VERSION = 1

// `ok`: beating and its checks pass; `degraded`: beating, but a check fails (or only some
// of its copies are ok); `late`: a beat missed; `down`: no beat for a while (crashed or
// unreachable); `stopped`: it said it was shutting down.
export const SERVICE_STATES = ['ok', 'degraded', 'late', 'down', 'stopped'] as const
export type ServiceState = (typeof SERVICE_STATES)[number]

export const EVENT_KINDS = ['up', 'restarted', 'degraded', 'late', 'down', 'recovered', 'stopped'] as const
export type WatchdogEventKind = (typeof EVENT_KINDS)[number]

export type InstanceStatus = {
  instance: string
  state: ServiceState
  version: string
  started_at: string
  last_seen: string
  memory: { rss: number; heap: number }
  checks: Checks
}

export type ServiceStatus = { service: string; state: ServiceState; since: string; instances: InstanceStatus[] }

export type WatchdogEvent = { at: string; service: string; instance: string; kind: WatchdogEventKind; failing?: string[] }

export type WatchdogStatus = {
  v: typeof WATCHDOG_VERSION
  at: string
  started_at: string
  services: ServiceStatus[]
  events: WatchdogEvent[]
}

const isState = (value: unknown): value is ServiceState => isOneOf(SERVICE_STATES, value)

const isInstance = (value: unknown): value is InstanceStatus =>
  isObject(value) &&
  isText(value.instance, 100) &&
  isState(value.state) &&
  isText(value.version, 60) &&
  isDate(value.started_at) &&
  isDate(value.last_seen) &&
  isObject(value.memory) &&
  isCount(value.memory.rss) &&
  isCount(value.memory.heap) &&
  isObject(value.checks) &&
  Object.values(value.checks).every((ok) => typeof ok === 'boolean')

const isService = (value: unknown): value is ServiceStatus =>
  isObject(value) &&
  isServiceName(value.service) &&
  isState(value.state) &&
  isDate(value.since) &&
  Array.isArray(value.instances) &&
  value.instances.every(isInstance)

const isEvent = (value: unknown): value is WatchdogEvent =>
  isObject(value) &&
  isDate(value.at) &&
  isServiceName(value.service) &&
  isText(value.instance, 100) &&
  isOneOf(EVENT_KINDS, value.kind) &&
  (value.failing === undefined || (Array.isArray(value.failing) && value.failing.every((name) => isText(name, 32))))

const isWatchdogStatus = (value: unknown): value is WatchdogStatus =>
  isObject(value) &&
  value.v === WATCHDOG_VERSION &&
  isDate(value.at) &&
  isDate(value.started_at) &&
  Array.isArray(value.services) &&
  value.services.every(isService) &&
  Array.isArray(value.events) &&
  value.events.every(isEvent)

// The watchdog's answer, or null if it isn't a valid one.
export const parseWatchdogStatus = (value: unknown): WatchdogStatus | null => (isWatchdogStatus(value) ? value : null)
