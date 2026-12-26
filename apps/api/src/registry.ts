// The app's own services that have HTTP routes (made with `bun run new-service`): each says so
// in its heartbeat (its port and the permission its routes need), and the gateway forwards
// /api/<name>/… to it with a token for the request's user, without being touched. Only names
// that can be a service of the app (not the gateway's own routes, a network or a core
// service: contracts' mayBeAppService), only from its own subject (the bus lets no one beat
// for another), and only to its own name on the compose network: a beat can't send the
// gateway anywhere else. Forgotten when it stops beating (three beats missed) or stops.

import { heartbeatService, mayBeAppService, parseHeartbeat } from '@social-apis/contracts'
import { isPermission } from '@social-apis/core'
import { log } from '@social-apis/runtime'
import { config } from './config'

type Instance = { at: number; ttl: number }
type Entry = { port: number; permission: string | null; instances: Map<string, Instance> }

export type AppService = { name: string; url: string; permission: string | null; instances: number }

export const createRegistry = ({
  networks,
  // Where a service is: by default its name on the compose network.
  urlTemplate = config.serviceUrlTemplate,
  now = () => Date.now(),
}: {
  networks: readonly string[]
  urlTemplate?: string
  now?: () => number
}) => {
  const entries = new Map<string, Entry>()
  const warned = new Set<string>()
  const warn = (key: string, message: string) => {
    if (warned.has(key)) return
    warned.add(key)
    log.warn(message)
  }

  const hear = (subject: string, data: unknown) => {
    const from = heartbeatService(subject)
    const beat = parseHeartbeat(data)
    if (!from || !beat || beat.service !== from) return
    const entry = entries.get(from)
    if (!beat.http || beat.state === 'stopping') {
      entry?.instances.delete(beat.instance)
      return
    }
    if (!mayBeAppService(from, networks)) return warn(from, `${from} announces routes, but that name is not for a service: ignored`)
    const { port, permission } = beat.http
    if (permission !== null && !isPermission(permission, networks))
      return warn(`${from}:${permission}`, `${from} asks for an unknown permission (${permission}): not forwarded`)
    const instances = entry?.instances ?? new Map<string, Instance>()
    instances.set(beat.instance, { at: now(), ttl: 3 * beat.interval_ms })
    entries.set(from, { port, permission, instances })
  }

  const alive = (entry: Entry) => {
    for (const [instance, seen] of entry.instances) if (now() - seen.at >= seen.ttl) entry.instances.delete(instance)
    return entry.instances.size > 0
  }

  const describe = (name: string, entry: Entry): AppService => ({
    name,
    url: urlTemplate.replaceAll('{name}', name).replaceAll('{port}', String(entry.port)),
    permission: entry.permission,
    instances: entry.instances.size,
  })

  return {
    hear,
    // The service at /api/<name>, if one is beating now.
    find: (name: string): AppService | null => {
      const entry = entries.get(name)
      return entry && alive(entry) ? describe(name, entry) : null
    },
    list: (): AppService[] => [...entries].filter(([, entry]) => alive(entry)).map(([name, entry]) => describe(name, entry)),
  }
}

export type Registry = ReturnType<typeof createRegistry>

// The gateway's (index.ts makes it), for the access rules too (access.ts).
let shared: Registry | null = null
export const setAppServices = (registry: Registry) => {
  shared = registry
}
export const appServices = () => shared
