// The login's answers on the bus: one subject per action (rpc.auth.user.<action>), only the
// gateway may ask. Passwords and tokens arrive here and go nowhere else: never logged, never
// in an answer except the new token itself, once.

import { LOGIN_ACTIONS, parseLoginRequest, subjects, type LoginAction, type LoginRequests } from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import { Refused, type Login } from './login'
import { log } from '@social-apis/runtime'

type Handlers = { [A in LoginAction]: (request: LoginRequests[A]) => Promise<unknown> }

const handlers = (login: Login): Handlers => ({
  status: () => login.status(),
  login: (request) => login.login(request),
  'login-totp': (request) => login.loginTotp(request),
  session: (request) => login.session(request),
  logout: (request) => login.logout(request),
  password: (request) => login.changePassword(request),
  'totp-begin': (request) => login.totpBegin(request),
  'totp-confirm': (request) => login.totpConfirm(request),
  'totp-remove': (request) => login.totpRemove(request),
  'reset-create': (request) => login.resetCreate(request),
  'reset-check': (request) => login.resetCheck(request),
  'reset-use': (request) => login.resetUse(request),
  'users-status': (request) => login.usersStatus(request),
  'totp-disable': (request) => login.totpDisable(request),
  confirm: (request) => login.confirm(request),
  'sessions-list': (request) => login.sessionsList(request),
  'sessions-revoke': (request) => login.sessionsRevoke(request),
  'sessions-revoke-user': (request) => login.sessionsRevokeUser(request),
  'pair-create': (request) => login.pairCreate(request),
  'pair-use': (request) => login.pairUse(request),
  extension: (request) => login.extension(request),
  'extensions-list': (request) => login.extensionsList(request),
  'extension-revoke': (request) => login.extensionRevoke(request),
})

export const answerLogin = async (login: Login, action: LoginAction, data: unknown) => {
  const request = parseLoginRequest(action, data)
  if (!request) return { ok: false, error: 'invalid_request' }
  try {
    return { ok: true, result: await (handlers(login)[action] as (request: unknown) => Promise<unknown>)(request) }
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.code, ...(error.retryAfter ? { retry_after: error.retryAfter } : {}) }
    // Only the action and what went wrong: the request has passwords and tokens.
    log.error('Login action failed', { action, error })
    return { ok: false, error: 'unavailable' }
  }
}

export const serveLogin = (bus: Pick<Bus, 'subscribe'>, login: Login) =>
  bus.subscribe(subjects.loginRequests, ({ subject, data, respond }) => {
    const action = subject.slice('rpc.auth.user.'.length) as LoginAction
    if (!LOGIN_ACTIONS.includes(action)) return respond({ ok: false, error: 'invalid_request' })
    void answerLogin(login, action, data).then(respond)
  })
