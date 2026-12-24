// /api/download?url=&name=: a photo or video of a post as a download. Browsers only
// download files of this same site directly, so the networks' files come through here.
// Only from the networks' media servers (never any address: this is not a proxy).

import { Hono } from 'hono'
import type { NetworkApi } from '@social-apis/core/server'

const allowedIn = (hosts: string[]) => (raw: string) => {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.port && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
      ? url
      : null
  } catch {
    return null
  }
}

const MAX_REDIRECTS = 3

// `apis`: the networks, each with the hosts of its photos and videos (`mediaHosts`).
export const downloadRoutes = (apis: NetworkApi[]) => {
  const allowed = allowedIn([...new Set(apis.flatMap((api) => api.mediaHosts))])
  const routes = new Hono()

  routes.get('/', async (context) => {
    let url = allowed(context.req.query('url') ?? '')
    if (!url) return context.json({ error: 'Only photos and videos of the networks can be downloaded' }, 400)
    const name = (context.req.query('name') ?? 'social-apis').replace(/[^\w.-]+/g, '-').slice(0, 100) || 'social-apis'

    // Redirects are followed by hand, each one checked like the first address.
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' },
        signal: AbortSignal.timeout(30_000),
      })
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel()
        url = allowed(new URL(location, url).toString())
        if (!url) return context.json({ error: 'The file moved somewhere else' }, 502)
        continue
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        return context.json({ error: 'Could not get the file', message: `HTTP ${response.status}` }, 502)
      }
      const headers = new Headers({
        'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
        'content-disposition': `attachment; filename="${name}"`,
        'cache-control': 'private, max-age=600',
      })
      const length = response.headers.get('content-length')
      if (length) headers.set('content-length', length)
      return new Response(response.body, { status: 200, headers })
    }
    return context.json({ error: 'Too many redirects' }, 502)
  })

  return routes
}
