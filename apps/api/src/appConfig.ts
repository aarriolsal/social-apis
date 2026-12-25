// What the administrators turned off: whole networks, or some of their endpoints
// (app_settings). The gateway answers 503 for them before they reach a network, the jobs skip
// them and the web hides them (GET /api/config). Read from the database every little while
// and at once after a change.

import type { Context, Next } from 'hono'
import { appSettingsOf, type Database } from '@social-apis/db'
import type { NetworkApi } from '@social-apis/core/server'

export type AppConfig = {
  disabled_networks: string[]
  // "<network> <path>", the path as in the catalog: "x /users/:username/timeline".
  disabled_endpoints: string[]
}

const NONE: AppConfig = { disabled_networks: [], disabled_endpoints: [] }
const KEEP_MS = 15_000

let config = NONE
let readAt = 0

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])

export const loadAppConfig = async (db: Database | null): Promise<AppConfig> => {
  if (!db) return config
  if (Date.now() - readAt < KEEP_MS) return config
  const saved = await appSettingsOf(db)
  config = { disabled_networks: strings(saved.disabled_networks), disabled_endpoints: strings(saved.disabled_endpoints) }
  readAt = Date.now()
  return config
}

// After a change: read again on the next request.
export const forgetAppConfig = () => {
  readAt = 0
}

export const endpointKey = (network: string, path: string) => `${network} ${path}`

// Which catalog endpoint a request's path is (static segments win over parameters, as in
// the router): "/users/nasa/posts" → "/users/:username/posts".
export const endpointMatcher = (apis: NetworkApi[]) => {
  const patterns = new Map(
    apis.map((api) => [
      api.id,
      api.catalog.endpoints
        .map((endpoint) => {
          const segments = endpoint.path.split('/').filter(Boolean)
          const regex = new RegExp(
            `^/${segments.map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}/?$`,
          )
          return { path: endpoint.path, regex, fixed: segments.filter((segment) => !segment.startsWith(':')).length }
        })
        .sort((a, b) => b.fixed - a.fixed),
    ]),
  )
  return (network: string, path: string) => patterns.get(network)?.find((pattern) => pattern.regex.test(path))?.path ?? null
}

// The gateway's check before a network's routes: 503 for what's turned off. The catalog
// (GET /api/<network>) still answers, so the Explorer can show what's off.
export const disabledGuard = (apis: NetworkApi[], database: () => Database | null) => {
  const ids = new Set(apis.map((api) => api.id))
  const match = endpointMatcher(apis)
  return async (context: Context, next: Next) => {
    const [, , network = '', ...rest] = context.req.path.split('/')
    if (!ids.has(network)) return next()
    const path = `/${rest.join('/')}`
    if (path === '/') return next()
    const current = await loadAppConfig(database()).catch(() => config)
    if (current.disabled_networks.includes(network))
      return context.json({ error: 'network_disabled', message: `${network} is turned off by an administrator` }, 503)
    const endpoint = match(network, path)
    if (endpoint && current.disabled_endpoints.includes(endpointKey(network, endpoint)))
      return context.json({ error: 'endpoint_disabled', message: `${network} ${endpoint} is turned off by an administrator` }, 503)
    return next()
  }
}
