// The auth service (docker-compose.yml): signs the tokens services show to each other and
// gives out the public keys that check them (serve.ts), and the login: passwords, sessions,
// second factor, reset links (login.ts, serveLogin.ts), in its own database.

import { AUTH_SERVICE, parseUserEvent, subjects } from '@social-apis/contracts'
import { consumeEvents, serveHealth, startService } from '@social-apis/service-kit'
import { log } from '@social-apis/runtime'
import { authConfig } from './config'
import { openAuthDatabase } from './db'
import { createIssuer } from './keys'
import { createLogin } from './login'
import { readKey } from './secrets'
import { serveAuth } from './serve'
import { serveLogin } from './serveLogin'
import { usersOverBus } from './users'

const CLEAN_EVERY_MS = 60 * 60_000

const issuer = await createIssuer()
let database: Awaited<ReturnType<typeof openAuthDatabase>> | null = null

const service = startService({
  name: AUTH_SERVICE,
  checks: {
    keys: () => issuer.keySet().keys.length > 0,
    database: () =>
      database
        ? database.db.execute('SELECT 1').then(
            () => true,
            () => false,
          )
        : undefined,
  },
})
if (!service.bus) {
  log.error('Needs the bus (NATS_URL, NATS_NKEY_FILE)')
  process.exit(1)
}
const bus = service.bus
// Tokens between services don't need the database: they work from the start.
serveAuth(bus, issuer)
serveHealth(bus)

const totpKey = readKey(authConfig().totpKeyFile)
for (;;) {
  try {
    database = await openAuthDatabase()
    break
  } catch (error) {
    log.error('Database not available; trying again', { retry_s: 5, error })
    await Bun.sleep(5000)
  }
}

const login = createLogin({
  db: database.db,
  users: usersOverBus(bus),
  totpKey,
  revoked: (userId) => bus.publish(subjects.sessionsRevoked, { user_id: userId }),
})
serveLogin(bus, login)

// What happens to the users: a deleted one leaves nothing here, a disabled one is signed out.
consumeEvents(bus, subjects.userEvents, async (_subject, data) => {
  const event = parseUserEvent(data)
  if (!event || event.kind === 'role-changed') return
  if (event.kind === 'user-deleted') await login.userDeleted(event.id)
  else await login.userChanged(event.id)
})

setInterval(() => void login.clean().catch((error: unknown) => log.error('Could not clean expired sessions', { error })), CLEAN_EVERY_MS)
log.info('Ready')
