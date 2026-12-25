// /api/download?url=&name=: a photo or video of a post as a download. Browsers only
// download files of this same site directly, so the networks' files come through here.
// Only from the networks' media servers (mediaFetch.ts).

import { Hono } from 'hono'
import type { NetworkApi } from '@social-apis/core/server'
import { fetchMedia, mediaHostsOf, mediaUrlCheck } from './mediaFetch'

// `apis`: the networks, each with the hosts of its photos and videos (`mediaHosts`).
export const downloadRoutes = (apis: NetworkApi[]) => {
  const allowed = mediaUrlCheck(mediaHostsOf(apis))
  const routes = new Hono()

  routes.get('/', async (context) => {
    const url = allowed(context.req.query('url') ?? '')
    if (!url) return context.json({ error: 'Only photos and videos of the networks can be downloaded' }, 400)
    const name = (context.req.query('name') ?? 'social-apis').replace(/[^\w.-]+/g, '-').slice(0, 100) || 'social-apis'
    const fetched = await fetchMedia(url, allowed)
    if ('error' in fetched)
      return context.json(
        fetched.error.startsWith('HTTP') ? { error: 'Could not get the file', message: fetched.error } : { error: fetched.error },
        502,
      )
    const { response } = fetched as { response: Response }
    const headers = new Headers({
      'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'private, max-age=600',
    })
    const length = response.headers.get('content-length')
    if (length) headers.set('content-length', length)
    return new Response(response.body, { status: 200, headers })
  })

  return routes
}
