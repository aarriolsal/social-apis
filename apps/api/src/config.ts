// The gateway's configuration, from its environment, read and checked once when it starts:
// a value that makes no sense stops it at once, saying every problem (`readConfig`).
import { resolve } from 'node:path'
import { NETWORK_APIS } from '@social-apis/networks'
import { readConfig } from '@social-apis/runtime'

export const config = readConfig((env) => {
  // Where a network's own service is, if it runs apart: <NETWORK>_SERVICE_URL, or for all of
  // them NETWORK_SERVICE_URL with {id} in it (http://{id}:3000 in docker-compose.yml). A
  // network without one runs inside the gateway.
  const template = env.string('NETWORK_SERVICE_URL', undefined)
  const networkServices = new Map<string, string>()
  for (const { id } of NETWORK_APIS) {
    const url = env.url(`${id.toUpperCase()}_SERVICE_URL`, template?.replaceAll('{id}', id).replace(/\/+$/, ''))
    if (url) networkServices.set(id, url)
  }
  return {
    port: env.port('PORT', 3001),
    // The built frontend (apps/web/dist), served by this same server in production.
    webDist: resolve(env.string('WEB_DIST', resolve(import.meta.dir, '../../web/dist'))),
    networkServices,
    // Where the app's own services are (registry.ts).
    serviceUrlTemplate: env.string('SERVICE_URL_TEMPLATE', 'http://{name}:{port}'),
    // Background jobs (worker.ts): only in the process that runs them.
    jobs: {
      worker: env.flag('JOBS_WORKER'),
      // Never asks a network more often than this.
      paceMs: env.int('JOBS_PACE_MS', 3000, { min: 1 }),
      followMinutes: env.int('FOLLOW_REFRESH_MINUTES', 120, { min: 1 }),
      indexMinutes: env.int('INDEX_REFRESH_MINUTES', 180, { min: 1 }),
      indexMax: env.int('INDEX_MAX', 500, { min: 1 }),
      indexMinSize: env.int('INDEX_MIN_SIZE', 1000, { min: 1 }),
    },
    // Posts not seen again in this many days are removed (unless someone follows their author).
    contentRetentionDays: env.int('CONTENT_RETENTION_DAYS', 365, { min: 1 }),
  }
})
