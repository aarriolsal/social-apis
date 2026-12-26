// The users service (docker-compose.yml): who each user is and what each role allows, in its
// own database, answered over the bus (serve.ts); every change is an event (outbox.ts).

import { USERS_SERVICE } from '@social-apis/contracts'
import { publishEvent, serveHealth, startService } from '@social-apis/service-kit'
import { openUsersDatabase } from './db'
import { createOutbox } from './outbox'
import { serveUsers } from './serve'
import { createStore } from './store'

let healthy: () => boolean | undefined = () => undefined
const service = startService({
  name: USERS_SERVICE,
  checks: {
    database: () =>
      database
        ? database.db.execute('SELECT 1').then(
            () => true,
            () => false,
          )
        : undefined,
    events: () => healthy(),
  },
})
if (!service.bus) {
  console.error('The users service needs the bus (NATS_URL, NATS_NKEY_FILE)')
  process.exit(1)
}
const bus = service.bus

let database: Awaited<ReturnType<typeof openUsersDatabase>> | null = null
// The database may not answer yet (starting together): tried again until it does.
for (;;) {
  try {
    database = await openUsersDatabase()
    break
  } catch (error) {
    console.error(`Users database: ${error instanceof Error ? error.message : String(error)}; trying again in 5 s`)
    await Bun.sleep(5000)
  }
}

const store = createStore(database.db)
const outbox = createOutbox({ db: database.db, publish: (subject, payload, id) => publishEvent(bus, subject, payload, id) })
healthy = outbox.healthy
serveUsers(bus, store, outbox.wake)
// The default user exists from the start (while there's no login, it's who uses the app).
await store.defaultUser()
outbox.wake()

serveHealth(bus)
console.log('Users service ready')
