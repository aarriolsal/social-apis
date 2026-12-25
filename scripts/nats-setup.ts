// Creates each service's credential for the bus (an NKey seed, a secret file readable only
// by its owner) and the NATS server's configuration with their public keys and permissions.
// Run once, and again after adding a service: existing seeds are kept, missing ones created.
//
//   bun run nats:setup            # in ~/.local/share/social-apis/nats (or NATS_SECRETS_DIR)
//
// It never prints a seed.

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { AUTH_SERVICE, BACKUP_SERVICE, GATEWAY, USERS_SERVICE, WATCHDOG } from '@social-apis/contracts'
import { NETWORK_APIS } from '@social-apis/networks'
import { createServiceKey, natsConfig, publicKeyOf } from '@social-apis/service-kit'

const dir = process.env.NATS_SECRETS_DIR ?? join(homedir(), '.local/share/social-apis/nats')
mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)

const services = [GATEWAY, WATCHDOG, BACKUP_SERVICE, AUTH_SERVICE, USERS_SERVICE, ...NETWORK_APIS.map((api) => api.id)]

const keys = services.map((service) => {
  const path = join(dir, `${service}.nk`)
  if (existsSync(path)) {
    chmodSync(path, 0o600)
    console.log(`  = ${service}`)
    return { service, publicKey: publicKeyOf(readFileSync(path, 'utf8')) }
  }
  const key = createServiceKey()
  writeFileSync(path, `${key.seed}\n`, { mode: 0o600 })
  console.log(`  + ${service}`)
  return { service, publicKey: key.publicKey }
})

// Only public keys: readable by the NATS container's user.
writeFileSync(join(dir, 'nats.conf'), natsConfig(keys), { mode: 0o644 })
chmodSync(join(dir, 'nats.conf'), 0o644)
console.log(`NATS: ${keys.length} services in ${join(dir, 'nats.conf')}`)
console.log('Then, if NATS is running: docker compose kill -s HUP nats (reloads it without cutting anyone off)')
