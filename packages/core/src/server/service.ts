// The HTTP side shared by every service: a network's own service (packages/<network>/src/
// server.ts) and the gateway (apps/api), which can also run networks in its own process.

import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { bearerToken, createTokenVerifier, startService, type TokenVerifier } from '@social-apis/service-kit'
import type { NetworkApi } from './api'
import { AccountError, errorResponse, NetworkError, ServiceUnavailableError } from './errors'
import { runAsUser } from './user'

const IS_DEBUG = Boolean(process.env.DEBUG)

// The app's browser extension (apps/extension) sends the browser's session, and pairs itself
// with a code, from its own origin, and only there. A website can't send from an extension's
// origin.
const EXTENSION_ORIGIN = /^(?:chrome|moz|safari-web)-extension:\/\//
const EXTENSION_PATHS = [/^\/api\/accounts\/[^/]+\/session$/, /^\/api\/auth\/pair\/use$/]
const fromExtension = (origin: string, path: string) => EXTENSION_ORIGIN.test(origin) && EXTENSION_PATHS.some((each) => each.test(path))

// How a service that runs apart knows who a request is from: the token another service sent
// (Authorization: Bearer), checked against the auth service's keys. Refused: a 401, and the
// request goes no further. /api/health needs none (the gateway's and Docker's checks).
export type ServiceAuth = { kind: 'tokens'; verifier: TokenVerifier } | { kind: 'none' } | { kind: 'refuse'; why: string }

const unauthorized = (context: Context, message: string) => {
  context.header('www-authenticate', 'Bearer error="invalid_token"')
  return context.json({ error: 'invalid_token', message }, 401)
}

const tokenGuard =
  (auth: ServiceAuth): MiddlewareHandler =>
  async (context, next) => {
    if (context.req.path === '/api/health') return next()
    if (auth.kind === 'none') return runAsUser(null, next)
    if (auth.kind === 'refuse') return context.json({ error: 'Service unavailable', message: auth.why }, 503)
    const checked = await auth.verifier.check(bearerToken(context.req.header('authorization')))
    if ('claims' in checked) return runAsUser(checked.claims.sub, next)
    // Why, but never the token itself.
    console.warn(`Refused a request to ${context.req.path}: ${checked.reason}`)
    return unauthorized(context, 'This service only answers requests with a valid token')
  }

// The routes of some networks (and their accounts), under /api, with the same checks and
// error answers everywhere. Who the request's user is: `userOf` in the gateway (it decides
// it); in a network's own service, what the token the gateway sent says (`auth`).
export const createServer = ({
  apis,
  accounts,
  userOf,
  auth,
  guards = [],
}: {
  apis: NetworkApi[]
  accounts?: Hono
  userOf?: (context: Context) => Promise<string | null>
  auth?: ServiceAuth
  // Checks before every route, in order (the gateway's: who may use it, what an
  // administrator turned off).
  guards?: MiddlewareHandler[]
}) => {
  const app = new Hono()

  // Requests that change something must come from the app's own pages, so another website
  // open in the same browser can't send them (on top of the session cookie being SameSite).
  app.use('/api/*', async (context, next) => {
    const origin = context.req.header('origin')
    if (
      context.req.method !== 'GET' &&
      origin &&
      new URL(origin).host !== new URL(context.req.url).host &&
      !fromExtension(origin, context.req.path)
    ) {
      return context.json({ error: 'Cross-site request refused' }, 403)
    }
    return next()
  })

  if (userOf) app.use('/api/*', async (context, next) => runAsUser(await userOf(context), next))
  else app.use('/api/*', tokenGuard(auth ?? { kind: 'refuse', why: 'This service has no way to check who calls it' }))
  for (const guard of guards) app.use('/api/*', guard)

  if (accounts) app.route('/api/accounts', accounts)
  for (const api of apis) app.route(`/api/${api.id}`, api.routes)

  app.onError((error, context) => {
    // A network failed, limited this server, asked for a captcha or needs an account.
    if (error instanceof NetworkError || error instanceof AccountError) {
      if (IS_DEBUG && error instanceof NetworkError) console.error(error.message, error.details ? JSON.stringify(error.details) : '')
      const { status, body } = errorResponse(error)
      if (error instanceof NetworkError && error.retryAfter) context.header('retry-after', String(error.retryAfter))
      return context.json(body, status)
    }
    if (error instanceof DOMException && error.name === 'TimeoutError') return context.json({ error: 'Upstream request timed out' }, 504)
    if (error instanceof ServiceUnavailableError) {
      console.error(`${error.service}: ${error.message}`)
      return context.json({ error: 'service_unavailable', service: error.service, message: error.message }, 503)
    }
    console.error(error)
    return context.json({ error: 'Internal Server Error' }, 500)
  })
  return app
}

// Runs one network as its own service: its API under /api/<id>, its accounts (if it has
// any) under /api/accounts, and /api/health; on the bus (if there's one) it beats with its
// id as name. `onStop`: closes what it holds.
export const serveNetwork = ({ api, accounts, onStop }: { api: NetworkApi; accounts?: Hono; onStop?: () => Promise<unknown> }) => {
  const service = startService({ name: api.id, onStop })
  const app = createServer({ apis: [api], accounts, auth: serviceAuth(service.bus, api.id) })
  app.get('/api/health', (context) => context.json({ ok: true, service: api.id }))
  app.all('*', (context) => context.json({ error: 'Not Found' }, 404))

  const listen = Number(process.env.PORT ?? api.port)
  console.log(`${api.id} service listening on http://localhost:${listen}`)
  // Bun.serve options: a slow network's answer can take longer than Bun's default 10 s.
  return { port: listen, idleTimeout: 60, fetch: app.fetch }
}

// Runs one of the app's own services (made with `bun run new-service`): its routes under
// /api/<name>, only for requests with a valid token for it (the gateway's, for the request's
// user: `requestUser()`), and /api/health. Its heartbeat says it has routes (`port`, and the
// `permission` they need, null for anyone signed in), so the gateway forwards to it by
// itself (contracts/registry.ts).
export const serveService = ({
  name,
  routes,
  port,
  permission = null,
  onStop,
  auth,
}: {
  name: string
  routes: Hono
  port: number
  permission?: string | null
  onStop?: () => Promise<unknown>
  // How it checks who calls it (by default, the tokens; tests change it).
  auth?: ServiceAuth
}) => {
  const listen = Number(process.env.PORT ?? port)
  const service = startService({ name, onStop, http: { port: listen, permission } })
  const app = new Hono()
  app.get('/api/health', (context) => context.json({ ok: true, service: name }))
  app.use('/api/*', tokenGuard(auth ?? serviceAuth(service.bus, name)))
  app.route(`/api/${name}`, routes)
  app.all('*', (context) => context.json({ error: 'Not Found' }, 404))
  app.onError((error, context) => {
    if (error instanceof ServiceUnavailableError) {
      console.error(`${error.service}: ${error.message}`)
      return context.json({ error: 'service_unavailable', service: error.service, message: error.message }, 503)
    }
    console.error(error)
    return context.json({ error: 'Internal Server Error' }, 500)
  })
  console.log(`${name} service listening on http://localhost:${listen}`)
  return { port: listen, idleTimeout: 60, fetch: app.fetch, app }
}

// How a network's own service checks who calls it. With the bus: the tokens. Without it, only
// in development and only if asked (SERVICE_TOKENS=off, and never with NATS_URL set): no
// checks, and no user in particular. Otherwise (a bus that should be there and isn't) every
// request is refused rather than let through unchecked.
export const serviceAuth = (bus: Parameters<typeof createTokenVerifier>[0]['bus'] | null, audience: string): ServiceAuth => {
  if (bus) return { kind: 'tokens', verifier: createTokenVerifier({ bus, audience }) }
  if (process.env.SERVICE_TOKENS === 'off' && !process.env.NATS_URL) {
    console.warn(`${audience}: SERVICE_TOKENS=off, requests are not checked (development only)`)
    return { kind: 'none' }
  }
  console.error(`${audience}: no bus to check tokens with; every request will be refused`)
  return { kind: 'refuse', why: 'This service cannot check tokens without the bus' }
}

// Headers not passed on between services (they describe the connection, not the request),
// and those only the forwarding service may set (who the request is from).
const HOP_HEADERS = ['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'content-length', 'origin', 'authorization']

// Passes a request on to another service (`base`: its address) and its answer back,
// streamed (lists, files with Range, Server-Sent Events alike). `authorization`: the token
// for that service (never what the client sent).
export const forward = async (request: Request, base: string, authorization: string | null = null) => {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  for (const name of HOP_HEADERS) headers.delete(name)
  if (authorization) headers.set('authorization', authorization)
  const hasBody = !['GET', 'HEAD'].includes(request.method)
  try {
    const answer = await fetch(new URL(url.pathname + url.search, base), {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
      // Request bodies are streamed (the fetch spec asks for `duplex` then).
      duplex: hasBody ? 'half' : undefined,
    })
    const out = new Headers(answer.headers)
    out.delete('content-encoding')
    out.delete('content-length')
    return new Response(answer.body, { status: answer.status, headers: out })
  } catch {
    return Response.json({ error: 'Service unavailable', message: `${new URL(base).host} is not answering` }, { status: 503 })
  }
}
