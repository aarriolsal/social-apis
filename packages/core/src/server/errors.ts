// The one error every network client throws. The API server turns it into an HTTP answer
// (see `errorResponse`), the same way for every network.

// upstream: the network answered with an error or something unreadable (502).
// rate_limited: it is limiting this server (or its IP); it passes after a while (503).
// login_required: it asks to log in to keep reading logged out; also passes (503).
// captcha: it wants a human to solve a captcha; `retryAfter` says when to try again (503).
export type NetworkErrorCode = 'upstream' | 'rate_limited' | 'login_required' | 'captcha'

export class NetworkError extends Error {
  constructor(
    // The network's name, as people read it («X», «TikTok»).
    readonly network: string,
    message: string,
    readonly code: NetworkErrorCode = 'upstream',
    // retryAfter: seconds until trying again makes sense, if known. details: whatever helps
    // debugging (the network's error body…); logged with DEBUG=1, never sent.
    { retryAfter = null, details }: { retryAfter?: number | null; details?: unknown } = {},
  ) {
    super(message)
    this.name = `${network}Error`
    this.retryAfter = retryAfter
    this.details = details
  }

  readonly retryAfter: number | null
  readonly details: unknown
}

// What needs an account of a network (connected in «Cuentas»). account_required: none is
// connected; session_expired: the network logged it out; busy: it is being connected now.
export type AccountErrorCode = 'account_required' | 'session_expired' | 'busy'

export class AccountError extends Error {
  constructor(
    message: string,
    readonly code: AccountErrorCode,
  ) {
    super(message)
    this.name = 'AccountError'
  }
}

// Another of the app's services that this answer needs didn't answer (the users service…):
// a 503 that says which, whatever route it happened in.
export class ServiceUnavailableError extends Error {
  constructor(
    readonly service: string,
    message: string,
  ) {
    super(message)
    this.name = 'ServiceUnavailableError'
  }
}

// Status and JSON body for a NetworkError or AccountError: { error, message, retry_after? }.
export const errorResponse = (error: NetworkError | AccountError) => {
  if (error instanceof AccountError)
    return { status: error.code === 'busy' ? (409 as const) : (412 as const), body: { error: error.code, message: error.message } }
  if (error.code === 'captcha')
    return { status: 503 as const, body: { error: 'captcha', message: error.message, retry_after: error.retryAfter } }
  if (error.code === 'rate_limited' || error.code === 'login_required')
    return { status: 503 as const, body: { error: `${error.network} is limiting this server, try again later`, message: error.message } }
  return { status: 502 as const, body: { error: 'Upstream request failed', message: error.message } }
}
