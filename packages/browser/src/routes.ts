import { Hono } from 'hono'
import { accountsStatus, cancelConnect, checkAccount, disconnectAccount, importSession, remoteViewOf, startConnect } from './accounts'
import { parseInput, VIEWPORT } from './remote'
import { canOpenWindow } from './chrome'
import { ACCOUNT_NETWORKS, type AccountNetwork } from './networks'

// The accounts routes for some networks (a network's own service serves only its own).
export const accountRoutesFor = (networks: AccountNetwork[]) => {
  const accountRoutes = new Hono()
  const isAccountNetwork = (value: string): value is AccountNetwork => (networks as string[]).includes(value)

  // Networks whose browser work another instance does (see TIKTOK_DELEGATE_URL in the
  // TikTok package): their account has to be connected there, not here.
  const elsewhere = () => (process.env.TIKTOK_DELEGATE_URL ? ['tiktok'] : [])

  // `login`: where the login page shows up (a window on the server, or inside the web).
  accountRoutes.get('/', (context) =>
    context.json({
      accounts: accountsStatus(networks),
      login: canOpenWindow() ? 'window' : 'remote',
      elsewhere: elsewhere().filter((network) => (networks as string[]).includes(network)),
    }),
  )

  accountRoutes.post('/:network/connect', async (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    await startConnect(network)
    return context.json({ ok: true })
  })

  // The login page while connecting without a window: frames (Server-Sent Events)...
  accountRoutes.get('/:network/remote/stream', (context) => {
    const network = context.req.param('network')
    const view = isAccountNetwork(network) ? remoteViewOf(network) : null
    if (!view) return context.json({ error: 'No login in progress' }, 404)
    return new Response(view.stream(), {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-store', 'x-accel-buffering': 'no' },
    })
  })

  // ...and the user's clicks and keys. The body is never logged: it can be the password.
  accountRoutes.post('/:network/remote/input', async (context) => {
    const network = context.req.param('network')
    const view = isAccountNetwork(network) ? remoteViewOf(network) : null
    if (!view) return context.json({ error: 'No login in progress' }, 404)
    const event = parseInput(await context.req.json().catch(() => null))
    if (!event) return context.json({ error: 'Invalid input', viewport: VIEWPORT }, 400)
    await view.input(event)
    return context.json({ ok: true })
  })

  // Connects with a session pasted from the user's browser: body { cookies } (a `cookie`
  // header, a cookie extension's JSON or cookies.txt). Never logged: it is the session.
  accountRoutes.post('/:network/session', async (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    const body = (await context.req.json().catch(() => null)) as { cookies?: unknown } | null
    if (typeof body?.cookies !== 'string' || !body.cookies.trim() || body.cookies.length > 100_000)
      return context.json({ error: 'Invalid cookies' }, 400)
    const result = await importSession(network, body.cookies)
    if (!('reason' in result)) return context.json(result)
    return context.json(
      result.reason === 'missing'
        ? { error: `Missing cookies: ${result.missing?.join(', ')}`, missing: result.missing }
        : { error: 'The network did not accept the session', rejected: true },
      400,
    )
  })

  accountRoutes.post('/:network/cancel', (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    cancelConnect(network)
    return context.json({ ok: true })
  })

  accountRoutes.post('/:network/check', async (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    return context.json({ ok: await checkAccount(network) })
  })

  accountRoutes.delete('/:network', async (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    await disconnectAccount(network)
    return context.json({ ok: true })
  })

  return accountRoutes
}

// Every network's accounts (when one process serves them all).
export const accountRoutes = accountRoutesFor(Object.keys(ACCOUNT_NETWORKS) as AccountNetwork[])
