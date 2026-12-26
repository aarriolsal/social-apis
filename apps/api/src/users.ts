// The users and the roles, asked to the users service (apps/users) over the bus. Answers are
// checked before they're used; a refusal by its rules comes back as its code ('last_admin'…),
// as the routes expect; the service not answering is a ServiceUnavailableError (a 503).
// Without a bus there are no users (development without NATS): `usersAvailable()` says so.

import { ServiceUnavailableError } from '@social-apis/core/server'
import {
  isResolvedUser,
  isRoleInfo,
  isUser,
  parseUsersReply,
  ROLE_ERRORS,
  subjects,
  USER_ERRORS,
  USERS_SERVICE,
  USERS_VERSION,
  type ResolvedUser,
  type RoleChange,
  type RoleError,
  type RoleInfo,
  type User,
  type UserChange,
  type UserError,
  type UsersAction,
} from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'

let bus: Pick<Bus, 'request'> | null = null

export const connectUsers = (connected: Pick<Bus, 'request'> | null) => {
  bus = connected
}

export const usersAvailable = () => bus !== null

const REFUSALS = new Set<string>([...USER_ERRORS, ...ROLE_ERRORS])
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const ask = async <T>(
  action: UsersAction,
  data: Record<string, unknown>,
  check: (value: unknown) => boolean,
  timeoutMs = 5000,
): Promise<T> => {
  if (!bus) throw new ServiceUnavailableError(USERS_SERVICE, 'There is no bus to reach the users service')
  let answer: unknown
  try {
    answer = await bus.request(subjects.usersRequest(action), { v: USERS_VERSION, ...data }, timeoutMs)
  } catch (error) {
    throw new ServiceUnavailableError(
      USERS_SERVICE,
      `The users service did not answer (${error instanceof Error ? error.message : String(error)})`,
    )
  }
  const reply = parseUsersReply(answer)
  if (!reply) throw new ServiceUnavailableError(USERS_SERVICE, 'The users service answered something unexpected')
  if ('error' in reply) {
    if (REFUSALS.has(reply.error)) return reply.error as T
    throw new ServiceUnavailableError(USERS_SERVICE, `The users service could not do it (${reply.error})`)
  }
  if (!check(reply.result)) throw new ServiceUnavailableError(USERS_SERVICE, 'The users service answered something unexpected')
  return reply.result as T
}

export type RoleWithUsers = RoleInfo & { users: number }
const isRoleWithUsers = (value: unknown) => isRoleInfo(value) && typeof (value as RoleWithUsers).users === 'number'
const userOrCode = (value: unknown) => isUser(value)
const roleOrCode = (value: unknown) => isRoleInfo(value)

// Who a request is (null: the default user, while there's no login).
export const resolveUser = (id: string | null) =>
  ask<ResolvedUser | null>('resolve', { id }, (value) => value === null || isResolvedUser(value))
export const listUsers = () => ask<User[]>('list', {}, (value) => Array.isArray(value) && value.every(isUser))
export const findUser = (id: string) => ask<User | null>('get', { id }, (value) => value === null || isUser(value))
export const createUser = (input: { username: string; name: string; role?: string }) => ask<User | UserError>('create', input, userOrCode)
export const updateUser = (id: string, change: UserChange) => ask<User | UserError>('update', { id, change }, userOrCode)
export const deleteUser = (id: string) => ask<true | UserError>('delete', { id }, (value) => value === true)
export const updateUserSettings = (id: string, change: Record<string, unknown>) =>
  ask<Record<string, unknown> | null>('settings', { id, change }, (value) => value === null || isObject(value))
export const resetUserSettings = () => ask<true>('reset-settings', {}, (value) => value === true)
export const listRoles = () => ask<RoleWithUsers[]>('roles', {}, (value) => Array.isArray(value) && value.every(isRoleWithUsers))
export const createRole = (input: { id: string; name: string; description?: string; permissions: string[] }) =>
  ask<RoleInfo | RoleError>('role-create', input, roleOrCode)
export const updateRole = (id: string, change: RoleChange) => ask<RoleInfo | RoleError>('role-update', { id, change }, roleOrCode)
export const deleteRole = (id: string) => ask<true | RoleError>('role-delete', { id }, (value) => value === true)
