// For Docker's healthcheck of a service with no HTTP of its own (the watchdog, backups):
// healthy only while it hears the bus. Nothing else is served.

import type { Bus } from './bus'
import { serviceKitConfig } from './config'

export const serveHealth = (bus: Pick<Bus, 'connected'>, port = serviceKitConfig().port) =>
  Bun.serve({
    port,
    fetch: (request) =>
      new URL(request.url).pathname === '/health'
        ? Response.json({ ok: bus.connected() }, { status: bus.connected() ? 200 : 503 })
        : Response.json({ error: 'Not Found' }, { status: 404 }),
  })
