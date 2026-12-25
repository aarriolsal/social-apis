// Whose request this is, for what's personal on a network's service: the accounts (each
// user connects their own). The gateway decides who the user is (apps/api/src/auth.ts) and
// passes it on to the services in USER_HEADER; each service runs the request as that user,
// so `requestUser()` answers it anywhere below, across awaits.
//
// Only the gateway is reachable from outside (docker-compose.yml): it always replaces this
// header with its own decision, so a client can't choose another user's accounts.

import { AsyncLocalStorage } from 'node:async_hooks'

export const USER_HEADER = 'x-social-apis-user'

const users = new AsyncLocalStorage<string | null>()

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUserId = (value: string | null | undefined): value is string => Boolean(value && UUID.test(value))

// `null`: nobody in particular (no database to know users): the accounts of the whole app.
export const runAsUser = <T>(user: string | null, run: () => T): T => users.run(user, run)

export const requestUser = (): string | null => users.getStore() ?? null
