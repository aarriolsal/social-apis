// The watchdog service (docker-compose.yml): needs the bus (NATS_URL, NATS_NKEY_FILE).

import { WATCHDOG } from '@social-apis/contracts'
import { serveHealth, startService } from '@social-apis/service-kit'
import { log } from '@social-apis/runtime'
import { watch } from './watchdog'

let unwatch = () => {}
const service = startService({ name: WATCHDOG, onStop: async () => unwatch() })
if (!service.bus) {
  log.error('Needs the bus (NATS_URL, NATS_NKEY_FILE)')
  process.exit(1)
}
unwatch = watch(service.bus)
log.info('Listening to every heartbeat')

// For Docker's healthcheck: healthy only while it hears the bus.
serveHealth(service.bus)
