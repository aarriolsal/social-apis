// The HTTP side shared by every service: a network's own service (packages/<network>/src/
// server.ts) and the gateway (apps/api), which can also run networks in its own process.

import { Hono, type Context, type MiddlewareHandler } from 'hono'
import type { NetworkApi } from './api'
import { AccountError, errorResponse, NetworkError } from './errors'
import { isUserId, requestUser, runAsUser, USER_HEADER } from './user'

const IS_DEBUG = Boolean(process.env.DEBUG)

// The app's browser extension (apps/extension) sends the browser's session from its own
// origin, and only there. A website can't send from an extension's origin.
const EXTENSION_ORIGIN = /^(?:chrome|moz|safari-web)-extension:\/\//
const fromExtension = (origin: string, path: string) => EXTENSION_ORIGIN.test(origin) && /^\/api\/accounts\/[^/]+\/session$/.test(path)

// The routes of some networks (and their accounts), under /api, with the same checks and
// error answers everywhere. `userOf`: who the request's user is (the gateway decides it); a
// network's own service takes the one the gateway sent (USER_HEADER).
export const createServer = ({
  apis,
  accounts,
  userOf,
  guards = [],
}: {
  apis: NetworkApi[]
  accounts?: Hono
  userOf?: (context: Context) => Promise<string | null>
  // Checks before every route, in order (the gateway's: who may use it, what an
  // administrator turned off).
  guards?: MiddlewareHandler[]
}) => {
  const app = new Hono()

  // The app has no login: whoever reaches it can use it. Requests that change something
  // (connecting or removing an account) must still come from the app's own pages, so
  // another website open in the same browser can't send them.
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

  app.use('/api/*', async (context, next) => {
    const sent = context.req.header(USER_HEADER)
    const user = userOf ? await userOf(context) : isUserId(sent) ? sent : null
    await runAsUser(user, next)
  })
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
    console.error(error)
    return context.json({ error: 'Internal Server Error' }, 500)
  })
  return app
}

// Runs one network as its own service: its API under /api/<id>, its accounts (if it has
// any) under /api/accounts, and /api/health. `onStop`: closes what it holds.
export const serveNetwork = ({ api, accounts, onStop }: { api: NetworkApi; accounts?: Hono; onStop?: () => Promise<unknown> }) => {
  const app = createServer({ apis: [api], accounts })
  app.get('/api/health', (context) => context.json({ ok: true, service: api.id }))
  app.all('*', (context) => context.json({ error: 'Not Found' }, 404))

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => void (onStop?.() ?? Promise.resolve()).finally(() => process.exit(0)))
  }
  const listen = Number(process.env.PORT ?? api.port)
  console.log(`${api.id} service listening on http://localhost:${listen}`)
  // Bun.serve options: a slow network's answer can take longer than Bun's default 10 s.
  return { port: listen, idleTimeout: 60, fetch: app.fetch }
}

// Headers not passed on between services (they describe the connection, not the request).
const HOP_HEADERS = ['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'content-length', 'origin']

// Passes a request on to another service (`base`: its address) and its answer back,
// streamed (lists, files with Range, Server-Sent Events alike).
export const forward = async (request: Request, base: string) => {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  for (const name of HOP_HEADERS) headers.delete(name)
  // Whose request it is: only what this process decided, never what the client sent.
  headers.delete(USER_HEADER)
  const user = requestUser()
  if (user) headers.set(USER_HEADER, user)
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
