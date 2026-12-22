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
    // Seconds until trying again makes sense, if known.
    readonly retryAfter: number | null = null,
    // Whatever helps debugging (the network's error body…); logged with DEBUG=1, never sent.
    readonly details?: unknown,
  ) {
    super(message)
    this.name = `${network}Error`
  }
}

// Status and JSON body for a NetworkError: { error, message, retry_after? }.
export const errorResponse = (error: NetworkError) => {
  if (error.code === 'captcha')
    return { status: 503 as const, body: { error: 'captcha', message: error.message, retry_after: error.retryAfter } }
  if (error.code === 'rate_limited' || error.code === 'login_required')
    return { status: 503 as const, body: { error: `${error.network} is limiting this server, try again later`, message: error.message } }
  return { status: 502 as const, body: { error: 'Upstream request failed', message: error.message } }
}
