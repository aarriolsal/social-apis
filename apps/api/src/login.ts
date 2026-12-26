// The login, asked to the auth service over the bus (contracts/login.ts). A refusal comes back
// as `{ refused: <code> }` for the routes to answer; the service not answering is a
// ServiceUnavailableError (a 503). Passwords and tokens only pass through: never logged.

import { ServiceUnavailableError } from '@social-apis/core/server'
import {
  AUTH_SERVICE,
  isLoginResultOf,
  LOGIN_VERSION,
  parseLoginReply,
  subjects,
  type LoginAction,
  type LoginError,
  type LoginResults,
} from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import { errorMessage } from '@social-apis/runtime'

let bus: Pick<Bus, 'request' | 'subscribe'> | null = null

export const connectLogin = (connected: Pick<Bus, 'request' | 'subscribe'> | null) => {
  bus = connected
}

// Without a bus there's no login (development without NATS): everything is the default user's.
export const loginAvailable = () => bus !== null

const isObjectValue = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export type Refusal = { refused: LoginError; retry_after?: number }
export const isRefusal = (value: unknown): value is Refusal => typeof value === 'object' && value !== null && 'refused' in value

// Argon2id takes a moment, more with several at once: a generous wait.
// Its result is checked to be what that action answers (contracts' LoginResults).
export const askLogin = async <A extends LoginAction>(
  action: A,
  data: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<LoginResults[A] | Refusal> => {
  if (!bus) throw new ServiceUnavailableError(AUTH_SERVICE, 'There is no bus to reach the auth service')
  let answer: unknown
  try {
    answer = await bus.request(subjects.loginRequest(action), { v: LOGIN_VERSION, ...data }, timeoutMs)
  } catch (error) {
    throw new ServiceUnavailableError(AUTH_SERVICE, `The auth service did not answer (${errorMessage(error)})`)
  }
  const reply = parseLoginReply(answer)
  if (!reply) throw new ServiceUnavailableError(AUTH_SERVICE, 'The auth service answered something unexpected')
  if ('error' in reply) {
    if (reply.error === 'unavailable') throw new ServiceUnavailableError(AUTH_SERVICE, 'The auth service could not do it')
    return { refused: reply.error, ...(reply.retry_after ? { retry_after: reply.retry_after } : {}) }
  }
  const { result } = reply
  if (!isLoginResultOf(action, result)) throw new ServiceUnavailableError(AUTH_SERVICE, 'The auth service answered something unexpected')
  return result
}

// When the auth service says someone's sessions ended.
export const onSessionsRevoked = (handle: (userId: string) => void) =>
  bus?.subscribe(subjects.sessionsRevoked, ({ data }) => {
    if (isObjectValue(data) && typeof data.user_id === 'string') handle(data.user_id)
  })
