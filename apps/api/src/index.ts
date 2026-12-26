// The gateway: serves the web app and /api. Each network runs as its own service
// (packages/<network>/src/server.ts) when its address is given in <NETWORK>_SERVICE_URL
// (e.g. X_SERVICE_URL=http://x:3103, or NETWORK_SERVICE_URL=http://{id}:3000 for all): then its API and its account are forwarded there.
// A network without an address runs inside this process, so with none set this is the
// whole app in one process (development, the host instance).

import { keysOf } from '@social-apis/core'
import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import type { Server } from 'bun'
import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'
import { accountRoutesFor, ACCOUNT_NETWORKS, adoptAccounts, isAccountNetwork } from '@social-apis/accounts'
import type { AccountStatus } from '@social-apis/accounts/apiTypes'
import { createServer, forward, requestUser, runAsUser } from '@social-apis/core/server'
import { NETWORK_APIS } from '@social-apis/networks'
import { contentRoutes, startRetention } from './content'
import { downloadRoutes } from './download'
import { jobRoutes } from './jobs'
import { statsRoutes } from './stats'
import { adminRoutes } from './admin'
import { accessGuard } from './access'
import { disabledGuard, loadAppConfig } from './appConfig'
import { forgetSessionsOf, internalRequest, reauthGuard, requestUserId, sessionGuard } from './auth'
import { securityHeaders } from './headers'
import { authRoutes } from './authRoutes'
import { connectLogin, onSessionsRevoked } from './login'
import { connectDatabase, currentDatabase, libraryRoutes } from './library'
import { DEFAULT_SETTINGS, startWorker } from './worker'
import { createMediaArchive } from './mediaArchive'
import { createRegistry, setAppServices } from './registry'
import { storageFailure, storageFromEnv } from '@social-apis/storage'
import { MEDIA_BUCKET } from '@social-apis/storage/access'
import { GATEWAY, parseWatchdogStatus, subjects } from '@social-apis/contracts'
import { servicesStatus } from './services'
import { connectBackups } from './backups'
import { connectUsers, resolveUser, usersAvailable } from './users'
import { startUserEvents } from './userEvents'
import { bearer, createTokenSource, startService, TokenError } from '@social-apis/service-kit'
import { log } from '@social-apis/runtime'
import { config } from './config'

const { port, webDist } = config
// On the bus (if there's one): beats, and later asks the watchdog how every service is.
const service = startService({ name: GATEWAY })
// The database's copies: asked to the backup service over this bus.
connectBackups(service.bus)
// The users and roles: the users service's, asked over the bus; what it tells, heard here.
connectUsers(service.bus)
if (service.bus) startUserEvents(service.bus)
// The sign-in: the auth service's, over the bus; when it ends someone's sessions, the ones
// kept here go at once.
connectLogin(service.bus)
onSessionsRevoked(forgetSessionsOf)
// Where a network's own service is, if it runs apart (config.ts).
const serviceUrl = (id: string) => config.networkServices.get(id) ?? null

// The token a network's service needs to answer (from the auth service, over the bus), for
// this request's user. Without the bus, none (development: SERVICE_TOKENS=off on both sides).
const tokens = service.bus ? createTokenSource({ bus: service.bus }) : null
const authorizationFor = async (id: string) => (tokens ? bearer(await tokens.tokenFor(id, requestUser())) : null)

// A request to a network's service, with its token. A token refused (the auth service
// restarted and its keys changed) is asked for again once for what can be sent again.
const toService = async (id: string, base: string, request: Request) => {
  try {
    const answer = await forward(request, base, await authorizationFor(id))
    if (answer.status !== 401 || !tokens || !['GET', 'HEAD'].includes(request.method)) return answer
    tokens.forget()
    return forward(request, base, await authorizationFor(id))
  } catch (error) {
    if (!(error instanceof TokenError)) throw error
    log.error('No token to call a service', { service: id, error })
    return Response.json({ error: 'Service unavailable', message: `Could not get a token to call ${id}` }, { status: 503 })
  }
}

// The same, to a network known to run apart (its address made into the request).
const toServiceAt = (id: string, make: (base: string) => Request) => {
  const base = serviceUrl(id)
  return base ? toService(id, base, make(base)) : Promise.resolve(Response.json({ error: 'Not Found' }, { status: 404 }))
}

// The app's own services with routes: they say so in their heartbeats (registry.ts).
const registry = createRegistry({ networks: NETWORK_APIS.map((api) => api.id) })
setAppServices(registry)
service.bus?.subscribe(subjects.anyHeartbeat, (message) => registry.hear(message.subject, message.data))

// A request for one of them, with its token (null: no such service beating now).
const toAppService = async (name: string, request: Request) => {
  const found = registry.find(name)
  if (!found) return null
  try {
    return await forward(request, found.url, await authorizationFor(name))
  } catch (error) {
    if (!(error instanceof TokenError)) throw error
    log.error('No token to call a service', { service: name, error })
    return Response.json({ error: 'Service unavailable', message: `Could not get a token to call ${name}` }, { status: 503 })
  }
}

const local = NETWORK_APIS.filter((api) => !serviceUrl(api.id))
const remote = NETWORK_APIS.filter((api) => serviceUrl(api.id))
// A network's account is handled by that network's service (only it reads its session).
const accountNetworks = keysOf(ACCOUNT_NETWORKS)
const localAccounts = accountNetworks.filter((network) => !serviceUrl(network))
const remoteAccounts = accountNetworks.filter((network) => serviceUrl(network))

// ---------------------------------------------------------------- accounts

type AccountsList = { accounts: AccountStatus[] }
// What a service answers for its accounts (each one's fields are its own service's to give).
const isAccountsList = (value: unknown): value is AccountsList =>
  typeof value === 'object' && value !== null && 'accounts' in value && Array.isArray(value.accounts)
const accountsOf = async (answer: Response) => {
  const data: unknown = await answer.json()
  return isAccountsList(data) ? data : null
}

const localAccountRoutes = accountRoutesFor(localAccounts)
const accounts = new Hono()

// Every account, from this process and from each service, in the order of the networks.
accounts.get('/', async (context) => {
  const lists = await Promise.all([
    localAccounts.length ? Promise.resolve(localAccountRoutes.request('/')).then(accountsOf) : null,
    ...remoteAccounts.map((network) =>
      toServiceAt(network, (base) => new Request(`${base}/api/accounts`))
        .then((answer) => (answer.ok ? accountsOf(answer) : null))
        .catch(() => null),
    ),
  ])
  const found = lists.filter((list): list is AccountsList => list !== null)
  return context.json({
    accounts: found
      .flatMap((list) => list.accounts)
      .sort((a, b) => accountNetworks.indexOf(a.network) - accountNetworks.indexOf(b.network)),
  })
})

// One network's account: to its service if it runs apart; else to the routes below.
accounts.all('/:network/*', (context, next) => {
  const network = context.req.param('network')
  const base = isAccountNetwork(network) ? serviceUrl(network) : null
  return base ? toService(network, base, context.req.raw) : next()
})
accounts.all('/:network', (context, next) => {
  const network = context.req.param('network')
  const base = isAccountNetwork(network) ? serviceUrl(network) : null
  return base ? toService(network, base, context.req.raw) : next()
})
accounts.route('/', localAccountRoutes)

// ---------------------------------------------------------------- API

// Each request is its user's (auth.ts): their accounts, here and in the networks' services.
// Without a database there are no users: the app's accounts, right in DATA_DIR.
const app = createServer({
  apis: local,
  accounts,
  userOf: (context) => requestUserId(currentDatabase(), context),
  // Without a session, 401 (auth.ts); what the user's role doesn't allow, 403 (access.ts);
  // what an administrator turned off, 503. All here, before going to a network's service.
  guards: [
    sessionGuard,
    accessGuard(
      NETWORK_APIS.map((api) => api.id),
      currentDatabase,
    ),
    disabledGuard(NETWORK_APIS, currentDatabase),
    // Something dangerous, allowed: having proved who one is lately (auth.ts).
    reauthGuard,
  ],
})

// Signing in and out, one's password and second factor, reset links (open without a session).
app.route('/api/auth', authRoutes)

// Copies of the archive's photos and videos (off until an administrator turns it on).
const media = createMediaArchive({ apis: NETWORK_APIS, storage: storageFromEnv(MEDIA_BUCKET), database: currentDatabase })

// What the web hides: the networks and endpoints an administrator turned off; and whether to
// ask for the copy of a picture whose link stopped working.
app.get('/api/config', async (context) => {
  const [config, copies] = await Promise.all([
    loadAppConfig(currentDatabase()).catch(() => ({ disabled_networks: [], disabled_endpoints: [] })),
    media.offered(currentDatabase()).catch(() => false),
  ])
  return context.json({ ...config, media_copies: copies })
})

// The copy of a photo or video by the address it had (404: none). Never fetches anything.
app.get('/api/media', async (context) => {
  const db = currentDatabase()
  const url = context.req.query('url') ?? ''
  if (!db || !url || url.length > 4096) return context.json({ error: 'Not Found' }, 404)
  try {
    const copy = await media.serve(db, url, context.req.header('range'))
    return copy ?? context.json({ error: 'Not Found' }, 404)
  } catch (error) {
    log.error('Could not read a copy', { error: storageFailure('reading a copy', error) })
    return context.json({ error: 'storage_unavailable', message: 'The storage of the copies does not answer' }, 503)
  }
})

// Users, what they follow and their history (packages/db). The accounts connected before
// each user had their own become the default user's.
const adoptOnce = (): Promise<void> =>
  resolveUser(null).then(
    (user) => {
      if (user) adoptAccounts(user.id)
    },
    // The users service may not be up yet.
    () => void setTimeout(() => void adoptOnce(), 10_000),
  )
connectDatabase(async () => {
  if (usersAvailable()) await adoptOnce()
})
app.route('/api', libraryRoutes)
// Search over what was kept from every network.
app.route('/api/content', contentRoutes)
startRetention()
// Background jobs: followed items and the networks' indexes kept up to date (JOBS_WORKER=1).
app.route('/api/jobs', jobRoutes(NETWORK_APIS))
// The «Estadísticas» page: what was kept, how the followed profiles grow, how the jobs go.
app.route('/api/stats', statsRoutes)
// Photos and videos of posts as downloads (only from the networks' media servers).
app.route('/api/download', downloadRoutes(NETWORK_APIS))
// Its requests are made here, as the default user (auth.ts `internalRequest`).
startWorker({
  apis: NETWORK_APIS,
  fetch: async (path) => app.fetch(internalRequest(`http://localhost${path}`, AbortSignal.timeout(120_000))),
  database: currentDatabase,
})
if (DEFAULT_SETTINGS.enabled) media.start()

// Networks running apart: everything under /api/<network> goes to their service.
for (const [id, base] of config.networkServices) {
  app.all(`/api/${id}/*`, (context) => toService(id, base, context.req.raw))
  app.all(`/api/${id}`, (context) => toService(id, base, context.req.raw))
}

// Whether each service answers.
const servicesHealth = async () => ({
  in_process: local.map((api) => api.id),
  services: Object.fromEntries(
    await Promise.all(
      remote.map(async (api) => {
        const ok = await fetch(`${serviceUrl(api.id)}/api/health`, { signal: AbortSignal.timeout(3000) })
          .then((answer) => answer.ok)
          .catch(() => false)
        return [api.id, ok ? 'ok' : 'down'] as const
      }),
    ),
  ),
})

// How every service is: the watchdog's account over the bus, set against the services there
// should be (services.ts); the HTTP check if there's no bus or the watchdog doesn't answer.
const askWatchdog = async () => {
  if (!service.bus?.connected()) return null
  return service.bus
    .request(subjects.watchdogStatus, null, 1500)
    .then(parseWatchdogStatus)
    .catch(() => null)
}
const fullStatus = async () => {
  const [status, health] = await Promise.all([askWatchdog(), servicesHealth()])
  return servicesStatus({
    remote: remote.map((api) => api.id),
    inProcess: local.map((api) => api.id),
    bus: service.bus !== null,
    status,
    http: health.services,
  })
}

// This gateway, and whether each service answers.
app.get('/api/health', async (context) => context.json({ ok: true, ...(await servicesHealth()) }))

// The administration (only administrators).
// The accounts' routes at their full path, to make a request as another user (the
// administration managing theirs): it goes to the same routes and services as theirs would.
const accountsApp = new Hono().route('/api/accounts', accounts)
const accountsAs = async (userId: string, request: Request) => runAsUser(userId, () => accountsApp.fetch(request))

app.route('/api/admin', adminRoutes({ apis: NETWORK_APIS, health: servicesHealth, status: fullStatus, accountsAs, media }))

// The app's own services (registry.ts): whatever is left under /api/<name>, if one beats.
app.all('/api/:service/*', async (context, next) => (await toAppService(context.req.param('service'), context.req.raw)) ?? next())
app.all('/api/:service', async (context, next) => (await toAppService(context.req.param('service'), context.req.raw)) ?? next())

app.all('/api/*', (context) => context.json({ error: 'Not Found' }, 404))

// ---------------------------------------------------------------- web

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

log.info('Listening', {
  port,
  in_process: local.map((api) => api.id),
  services: Object.fromEntries(remote.map((api) => [api.id, serviceUrl(api.id)])),
})

// Security headers on everything this server answers (headers.ts).
const withHeaders = securityHeaders(existsSync(webDist) ? resolve(webDist, 'index.html') : null)

export default {
  port,
  // Some answers (a network that is slow, a service starting) take longer than Bun's default 10 s.
  idleTimeout: 60,
  fetch: async (request: Request, server: Server<unknown>) => withHeaders(request, await app.fetch(request, server)),
}
