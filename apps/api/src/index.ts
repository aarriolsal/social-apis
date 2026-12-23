import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'
import { AccountError, accountRoutes, closeAllBrowsers } from '@social-apis/browser'
import { errorResponse, NetworkError, type NetworkApi } from '@social-apis/core/server'
import { instagramApi } from '@social-apis/instagram'
import { telegramApi } from '@social-apis/telegram'
import { threadsApi } from '@social-apis/threads'
import { tiktokApi } from '@social-apis/tiktok'
import { xApi } from '@social-apis/x'

const port = +(process.env.PORT ?? 3001)
const isDebug = Boolean(process.env.DEBUG)
// Built frontend (apps/web/dist), served by this same server in production.
const webDist = resolve(process.env.WEB_DIST ?? resolve(import.meta.dir, '../../web/dist'))

const app = new Hono()

// The app has no login: whoever reaches this server can use it. Requests that change
// something (connecting or removing an account) must still come from the app's own pages,
// so another website open in the same browser can't send them.
app.use('/api/*', async (context, next) => {
  const origin = context.req.header('origin')
  if (context.req.method !== 'GET' && origin && new URL(origin).host !== new URL(context.req.url).host) {
    return context.json({ error: 'Cross-site request refused' }, 403)
  }
  return next()
})
app.route('/api/accounts', accountRoutes)

// Each network's API (packages/<network>/src/api.ts), under /api/<network>. To add a
// network, add its API here (see docs/ADDING_A_NETWORK.md).
const NETWORK_APIS: NetworkApi[] = [threadsApi, instagramApi, xApi, tiktokApi, telegramApi]
for (const api of NETWORK_APIS) app.route(`/api/${api.id}`, api.routes)

app.get('/api/health', (context) => context.json({ ok: true }))

app.all('/api/*', (context) => context.json({ error: 'Not Found' }, 404))

if (existsSync(webDist)) {
  // Built files have a hash in their name: they never change, so they can be cached for good.
  app.use('/assets/*', async (context, next) => {
    await next()
    if (context.res.ok) context.header('cache-control', 'public, max-age=31536000, immutable')
  })
  // serveStatic resolves `root` from the working directory.
  app.use('/*', serveStatic({ root: relative(process.cwd(), webDist) || '.' }))
  // A missing build file is a 404, not the app: an old page asking for a replaced bundle.
  app.get('/assets/*', (context) => context.text('Not Found', 404))
  // Client-side routes (e.g. /threads/@zuck) all load the SPA. Read on each request and
  // never cached, so a rebuild is picked up without restarting and points to the new bundle.
  const indexPath = resolve(webDist, 'index.html')
  app.get('*', (context) => {
    context.header('cache-control', 'no-cache')
    return context.html(readFileSync(indexPath, 'utf8'))
  })
}

app.notFound((context) => context.json({ error: 'Not Found' }, 404))

app.onError((error, context) => {
  // A network failed, limited this server or asked for a captcha: the same for every network.
  if (error instanceof NetworkError) {
    if (isDebug) console.error(error.message, error.details ? JSON.stringify(error.details) : '')
    const { status, body } = errorResponse(error)
    if (error.retryAfter) context.header('retry-after', String(error.retryAfter))
    return context.json(body, status)
  }

  if (error instanceof AccountError) {
    // account_required / session_expired: connect the account in the Accounts page.
    return context.json({ error: error.code, message: error.message }, error.code === 'busy' ? 409 : 412)
  }

  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return context.json({ error: 'Upstream request timed out' }, 504)
  }

  console.error(error)
  return context.json({ error: 'Internal Server Error' }, 500)
})

console.log(`API listening on http://localhost:${port}`)

// Headless browsers of the accounts close with the server.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void closeAllBrowsers().finally(() => process.exit(0))
  })
}

export default {
  port,
  // Checking an account or loading its Chrome can take longer than Bun's default 10 s.
  idleTimeout: 120,
  fetch: app.fetch,
}
