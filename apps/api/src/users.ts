// The users and the roles, asked to the users service (apps/users) over the bus. Answers are
// checked before they're used; a refusal by its rules comes back as its code ('last_admin'…),
// as the routes expect; the service not answering is a ServiceUnavailableError (a 503).
// Without a bus there are no users (development without NATS): `usersAvailable()` says so.

import { ServiceUnavailableError } from '@social-apis/core/server'
import {
  isUsersRefusalOf,
  isUsersResultOf,
  parseUsersReply,
  subjects,
  USERS_SERVICE,
  USERS_VERSION,
  type RoleChange,
  type UserChange,
  type UsersAction,
  type UsersRefusals,
  type UsersResults,
} from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import { errorMessage } from '@social-apis/runtime'

let bus: Pick<Bus, 'request'> | null = null

export const connectUsers = (connected: Pick<Bus, 'request'> | null) => {
  bus = connected
}

export const usersAvailable = () => bus !== null

// Its result is checked to be what that action answers; a refusal its rules give comes back as
// its code (contracts' UsersResults and UsersRefusals).
const ask = async <A extends UsersAction>(
  action: A,
  data: Record<string, unknown>,
  timeoutMs = 5000,
): Promise<UsersResults[A] | UsersRefusals[A]> => {
  if (!bus) throw new ServiceUnavailableError(USERS_SERVICE, 'There is no bus to reach the users service')
  let answer: unknown
  try {
    answer = await bus.request(subjects.usersRequest(action), { v: USERS_VERSION, ...data }, timeoutMs)
  } catch (error) {
    throw new ServiceUnavailableError(USERS_SERVICE, `The users service did not answer (${errorMessage(error)})`)
  }
  const reply = parseUsersReply(answer)
  if (!reply) throw new ServiceUnavailableError(USERS_SERVICE, 'The users service answered something unexpected')
  if ('error' in reply) {
    if (isUsersRefusalOf(action, reply.error)) return reply.error
    throw new ServiceUnavailableError(USERS_SERVICE, `The users service could not do it (${reply.error})`)
  }
  const { result } = reply
  if (!isUsersResultOf(action, result)) throw new ServiceUnavailableError(USERS_SERVICE, 'The users service answered something unexpected')
  return result
}

// Who a request is (null: the default user, while there's no login).
export const resolveUser = (id: string | null) => ask('resolve', { id })
export const listUsers = () => ask('list', {})
export const findUser = (id: string) => ask('get', { id })
export const createUser = (input: { username: string; name: string; role?: string }) => ask('create', input)
export const updateUser = (id: string, change: UserChange) => ask('update', { id, change })
export const deleteUser = (id: string) => ask('delete', { id })
export const updateUserSettings = (id: string, change: Record<string, unknown>) => ask('settings', { id, change })
export const resetUserSettings = () => ask('reset-settings', {})
export const listRoles = () => ask('roles', {})
export const createRole = (input: { id: string; name: string; description?: string; permissions: string[] }) => ask('role-create', input)
export const updateRole = (id: string, change: RoleChange) => ask('role-update', { id, change })
export const deleteRole = (id: string) => ask('role-delete', { id })
