// How every service is, for the administration: what the watchdog says (over the bus), set
// against the services there should be, so one that never beat shows as «unknown» instead of
// missing. Without the bus, or with the watchdog not answering, the old HTTP check.

import {
  APP_SERVICES,
  USERS_SERVICE,
  AUTH_SERVICE,
  BACKUP_SERVICE,
  GATEWAY,
  WATCHDOG,
  type ServiceState,
  type WatchdogEvent,
  type WatchdogStatus,
} from '@social-apis/contracts'

export type ServiceRow = {
  id: string
  state: ServiceState | 'in_process' | 'unknown'
  since: string | null
  last_seen: string | null
  started_at: string | null
  version: string | null
  // All its copies together.
  memory: number | null
  instances: number
  failing: string[]
}

// `off`: no bus configured; `down`: configured, but the watchdog doesn't answer.
export type ServicesStatus = { watchdog: 'ok' | 'down' | 'off'; services: ServiceRow[]; events: WatchdogEvent[] }

const empty = (id: string, state: ServiceRow['state']): ServiceRow => ({
  id,
  state,
  since: null,
  last_seen: null,
  started_at: null,
  version: null,
  memory: null,
  instances: 0,
  failing: [],
})

const latest = (dates: string[]) => dates.reduce<string | null>((max, date) => (!max || date > max ? date : max), null)
const earliest = (dates: string[]) => dates.reduce<string | null>((min, date) => (!min || date < min ? date : min), null)

export const servicesStatus = ({
  remote,
  inProcess,
  bus,
  status,
  http,
}: {
  // The networks running as their own service, and those inside the gateway.
  remote: string[]
  inProcess: string[]
  bus: boolean
  status: WatchdogStatus | null
  // Whether each remote network answers over HTTP (the fallback).
  http: Record<string, 'ok' | 'down'>
}): ServicesStatus => {
  const local = inProcess.map((id) => empty(id, 'in_process'))
  if (!bus || !status) {
    return {
      watchdog: bus ? 'down' : 'off',
      // This gateway answers: it's the one telling.
      services: [
        empty(GATEWAY, 'ok'),
        ...(bus ? [empty(WATCHDOG, 'down')] : []),
        ...remote.map((id) => empty(id, http[id] ?? 'down')),
        ...local,
      ],
      events: [],
    }
  }
  const known = new Map(status.services.map((service) => [service.service, service]))
  const expected = [GATEWAY, WATCHDOG, AUTH_SERVICE, USERS_SERVICE, BACKUP_SERVICE, ...remote, ...APP_SERVICES]
  const ids = [...expected, ...[...known.keys()].filter((id) => !expected.includes(id) && !inProcess.includes(id))]
  return {
    watchdog: 'ok',
    services: [
      ...ids.map((id): ServiceRow => {
        const service = known.get(id)
        if (!service) return empty(id, 'unknown')
        const live = service.instances.filter((instance) => instance.state !== 'stopped' && instance.state !== 'down')
        const counted = live.length ? live : service.instances
        return {
          id,
          state: service.state,
          since: service.since,
          last_seen: latest(service.instances.map((instance) => instance.last_seen)),
          started_at: earliest(counted.map((instance) => instance.started_at)),
          version: counted[0]?.version ?? null,
          memory: live.length ? live.reduce((sum, instance) => sum + instance.memory.rss, 0) : null,
          instances: live.length,
          failing: [...new Set(live.flatMap((instance) => Object.entries(instance.checks).flatMap(([name, ok]) => (ok ? [] : [name]))))],
        }
      }),
      ...local,
    ],
    events: status.events,
  }
}
