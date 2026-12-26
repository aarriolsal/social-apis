// The users service's answers on the bus: one subject per action (rpc.users.<action>), only
// the gateway may ask (its NATS permissions). Each request is read field by field; a refusal
// by the rules is `{ ok: false, error: <code> }`, which the gateway turns into its answer.

import { isOneOf } from '@social-apis/core'
import {
  parseUsersRequest,
  subjects,
  USERS_ACTIONS,
  type UsersAction,
  type UsersRefusals,
  type UsersRequests,
  type UsersResults,
} from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import type { Store } from './store'
import { log } from '@social-apis/runtime'

// Each action answers what contracts says it does (a result, or a code its rules refuse it with).
type Handlers = { [A in UsersAction]: (request: UsersRequests[A]) => Promise<UsersResults[A] | UsersRefusals[A]> }

const handlers = (store: Store): Handlers => ({
  resolve: ({ id }) => store.resolve(id),
  lookup: ({ username }) => store.lookup(username),
  list: () => store.listUsers(),
  get: ({ id }) => store.findUser(id),
  create: (request) => store.createUser(request),
  update: ({ id, change }) => store.updateUser(id, change),
  delete: ({ id }) => store.deleteUser(id),
  settings: ({ id, change }) => store.updateSettings(id, change),
  'reset-settings': () => store.resetSettings(),
  roles: () => store.listRoles(),
  'role-create': (request) => store.createRole(request),
  'role-update': ({ id, change }) => store.updateRole(id, change),
  'role-delete': ({ id }) => store.deleteRole(id),
})

// What a store function returns when the rules refuse: a code (a string). Everything else is
// a result (a user, a list, true, null…).
const REFUSALS = new Set([
  'username_taken',
  'last_admin',
  'default_user',
  'role_not_found',
  'not_found',
  'role_taken',
  'locked_role',
  'built_in_role',
  'role_in_use',
])

export const answer = async <A extends UsersAction>(store: Store, action: A, data: unknown, changed: () => void) => {
  const request = parseUsersRequest(action, data)
  if (!request) return { ok: false, error: 'invalid_request' }
  try {
    const handle: Handlers[A] = handlers(store)[action]
    const result = await handle(request)
    if (typeof result === 'string' && REFUSALS.has(result)) return { ok: false, error: result }
    if (!['resolve', 'lookup', 'list', 'get', 'roles'].includes(action)) changed()
    return { ok: true, result }
  } catch (error) {
    log.error('Users action failed', { action, error })
    return { ok: false, error: 'unavailable' }
  }
}

export const serveUsers = (bus: Pick<Bus, 'subscribe'>, store: Store, changed: () => void) =>
  bus.subscribe(subjects.usersRequests, ({ subject, data, respond }) => {
    const action = subject.slice('rpc.users.'.length)
    if (!isOneOf(USERS_ACTIONS, action)) return respond({ ok: false, error: 'invalid_request' })
    void answer(store, action, data, changed).then(respond)
  })
