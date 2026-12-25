// Which services the app has: the ones it's built of, one per network (named after its id, in
// packages/networks) and the app's own services made with `bun run new-service` (APP_SERVICES,
// which that script keeps). Every one gets a credential for the bus (scripts/nats-setup.ts)
// and shows in the administration even before its first beat.
//
// An app service with HTTP routes says so in its heartbeat (its port, and the permission its
// routes need): the gateway then forwards /api/<name>/… to it with a token, without being
// touched (apps/api/src/registry.ts).

import { AUTH_SERVICE, BACKUP_SERVICE, GATEWAY, isServiceName, USERS_SERVICE, WATCHDOG } from './subjects'

export const CORE_SERVICES: readonly string[] = [GATEWAY, WATCHDOG, BACKUP_SERVICE, AUTH_SERVICE, USERS_SERVICE]

// Made with `bun run new-service` (it adds them here).
export const APP_SERVICES: readonly string[] = []

// What the gateway answers itself under /api (or will): never a service's name.
export const RESERVED_NAMES: readonly string[] = [
  'accounts',
  'admin',
  'api',
  'auth',
  'config',
  'content',
  'download',
  'health',
  'jobs',
  'library',
  'me',
  'media',
  'stats',
  'web',
]

// Whether a service may have this name and be reached at /api/<name> (`networks`: the
// networks' ids, which have their own routes).
export const mayBeAppService = (name: string, networks: readonly string[]) =>
  isServiceName(name) && !CORE_SERVICES.includes(name) && !RESERVED_NAMES.includes(name) && !networks.includes(name)
