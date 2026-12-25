// Whose request this is, for what's personal on a network's service: the accounts (each
// user connects their own). The gateway decides who the user is (apps/api/src/auth.ts) and
// passes it on to a service in the token it gets for it from the auth service, signed, so a
// service can't be told another user by anyone else; each service runs the request as that
// user, so `requestUser()` answers it anywhere below, across awaits.

import { AsyncLocalStorage } from 'node:async_hooks'

const users = new AsyncLocalStorage<string | null>()

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUserId = (value: string | null | undefined): value is string => Boolean(value && UUID.test(value))

// `null`: nobody in particular (no database to know users): the accounts of the whole app.
export const runAsUser = <T>(user: string | null, run: () => T): T => users.run(user, run)

export const requestUser = (): string | null => users.getStore() ?? null
