// Who a user is, asked to the users service (lookup by username to sign in, resolve by id).
// An answer that isn't what it should be is an error, never a user.

import { isUsersResultOf, parseUsersReply, subjects, USERS_VERSION, type UsersResults } from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import type { UsersLookup } from './login'

export const usersOverBus = (bus: Pick<Bus, 'request'>, timeoutMs = 5000): UsersLookup => {
  const ask = async <A extends 'lookup' | 'resolve'>(action: A, data: object): Promise<UsersResults[A]> => {
    const reply = parseUsersReply(await bus.request(subjects.usersRequest(action), { v: USERS_VERSION, ...data }, timeoutMs))
    const result = reply?.ok ? reply.result : undefined
    if (!isUsersResultOf(action, result)) throw new Error(`The users service could not answer ${action}`)
    return result
  }
  return {
    lookup: (username) => ask('lookup', { username }),
    resolve: (id) => ask('resolve', { id }),
  }
}
