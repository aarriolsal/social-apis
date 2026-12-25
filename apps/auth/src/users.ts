// Who a user is, asked to the users service (lookup by username to sign in, resolve by id).
// An answer that isn't what it should be is an error, never a user.

import { isResolvedUser, isUser, parseUsersReply, subjects, USERS_VERSION, type ResolvedUser, type User } from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import type { UsersLookup } from './login'

export const usersOverBus = (bus: Pick<Bus, 'request'>, timeoutMs = 5000): UsersLookup => {
  const ask = async <T>(action: 'lookup' | 'resolve', data: object, check: (value: unknown) => boolean): Promise<T> => {
    const reply = parseUsersReply(await bus.request(subjects.usersRequest(action), { v: USERS_VERSION, ...data }, timeoutMs))
    if (!reply || !reply.ok || !check(reply.result)) throw new Error(`The users service could not answer ${action}`)
    return reply.result as T
  }
  return {
    lookup: (username) => ask<User | null>('lookup', { username }, (value) => value === null || isUser(value)),
    resolve: (id) => ask<ResolvedUser | null>('resolve', { id }, (value) => value === null || isResolvedUser(value)),
  }
}
