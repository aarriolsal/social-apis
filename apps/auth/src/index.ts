// The auth service (docker-compose.yml): signs the tokens services show to each other and
// gives out the public keys that check them, all over the bus (serve.ts).

import { AUTH_SERVICE } from '@social-apis/contracts'
import { serveHealth, startService } from '@social-apis/service-kit'
import { createIssuer } from './keys'
import { serveAuth } from './serve'

const issuer = await createIssuer()

const service = startService({ name: AUTH_SERVICE, checks: { keys: () => issuer.keySet().keys.length > 0 } })
if (!service.bus) {
  console.error('The auth service needs the bus (NATS_URL, NATS_NKEY_FILE)')
  process.exit(1)
}
serveAuth(service.bus, issuer)
serveHealth(service.bus)
console.log('Auth service ready')
