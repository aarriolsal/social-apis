import { keysOf } from '@social-apis/core'
import { Hono } from 'hono'
import { accountsStatus, checkAccount, disconnectAccount, importSession } from './accounts'
import { ACCOUNT_NETWORKS, type AccountNetwork } from './networks'
import { readBody } from '@social-apis/core/server'

// The accounts routes for some networks (a network's own service serves only its own).
export const accountRoutesFor = (networks: AccountNetwork[]) => {
  const accountRoutes = new Hono()
  const isAccountNetwork = (value: string): value is AccountNetwork => (networks as string[]).includes(value)

  accountRoutes.get('/', (context) => context.json({ accounts: accountsStatus(networks) }))

  // Connects with the session of the user's browser: body { cookies } (from the extension, or
  // pasted: a `cookie` header, a cookie extension's JSON or cookies.txt). Never logged: it is
  // the session.
  accountRoutes.post('/:network/session', async (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    const body = await readBody(context)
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

  accountRoutes.post('/:network/check', async (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    return context.json({ ok: await checkAccount(network) })
  })

  accountRoutes.delete('/:network', (context) => {
    const network = context.req.param('network')
    if (!isAccountNetwork(network)) return context.json({ error: 'Unknown network' }, 404)
    disconnectAccount(network)
    return context.json({ ok: true })
  })

  return accountRoutes
}

// Every network's accounts (when one process serves them all).
export const accountRoutes = accountRoutesFor(keysOf(ACCOUNT_NETWORKS))
