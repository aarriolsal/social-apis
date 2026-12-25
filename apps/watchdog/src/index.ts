// The watchdog service (docker-compose.yml): needs the bus (NATS_URL, NATS_NKEY_FILE).

import { WATCHDOG } from '@social-apis/contracts'
import { startService } from '@social-apis/service-kit'
import { watch } from './watchdog'

let unwatch = () => {}
const service = startService({ name: WATCHDOG, onStop: async () => unwatch() })
if (!service.bus) {
  console.error('The watchdog needs the bus: set NATS_URL and NATS_NKEY_FILE')
  process.exit(1)
}
unwatch = watch(service.bus)
console.log('Watchdog listening to every heartbeat')

// For Docker's healthcheck: healthy only while it hears the bus. Nothing else is served.
const bus = service.bus
Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  fetch: (request) =>
    new URL(request.url).pathname === '/health'
      ? Response.json({ ok: bus.connected() }, { status: bus.connected() ? 200 : 503 })
      : Response.json({ error: 'Not Found' }, { status: 404 }),
})
