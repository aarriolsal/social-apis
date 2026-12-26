// The backup service (docker-compose.yml): a copy of the database a day and the ones asked for
// over the bus, encrypted with age and kept in storage (Garage). Needs the bus, storage
// (S3_*) and the public key to encrypt with (BACKUP_RECIPIENT_FILE).

import { BACKUP_SERVICE, parseCreateRequest, parseDeleteRequest, subjects } from '@social-apis/contracts'
import { serveHealth, startService } from '@social-apis/service-kit'
import { storageFromEnv } from '@social-apis/storage'
import { BACKUPS_BUCKET } from '@social-apis/storage/access'
import { errorMessage, log } from '@social-apis/runtime'
import { createBackups } from './backups'
import { backupConfig } from './config'
import { databaseReady, encryptedDump, readRecipient } from './dump'

const storage = storageFromEnv(BACKUPS_BUCKET)
let recipient: string | null = null
try {
  recipient = readRecipient(backupConfig().recipientFile)
} catch (error) {
  // Without it, no copy is made (never an unencrypted one): the heartbeat says so.
  log.error('No key to encrypt the backups with: no backup will be made', { error })
}

const service = startService({
  name: BACKUP_SERVICE,
  checks: {
    database: databaseReady,
    storage: () => storage?.reachable() ?? false,
    encryption: () => recipient !== null,
  },
})
if (!service.bus || !storage) {
  log.error('Needs the bus (NATS_URL…) and storage (S3_ENDPOINT, S3_CREDENTIALS_FILE)')
  process.exit(1)
}

const backups = createBackups({
  storage,
  tmpDir: backupConfig().tmpDir,
  log: (line) => log.info(line),
  dump: async (out) => {
    if (!recipient) throw new Error('There is no key to encrypt the backups with')
    await encryptedDump(recipient)(out)
  },
})

service.bus.subscribe(subjects.backupCreate, ({ data, respond }) => {
  const request = parseCreateRequest(data)
  if (!request) return respond({ ok: false, error: 'Not a valid backup request' })
  backups.create(request.label).then(
    (result) => respond({ ok: true, result }),
    (error: unknown) => respond({ ok: false, error: errorMessage(error).slice(0, 300) }),
  )
})

service.bus.subscribe(subjects.backupDelete, ({ data, respond }) => {
  const request = parseDeleteRequest(data)
  if (!request) return respond({ ok: false, error: 'Not a valid backup name' })
  backups.remove(request.name).then(
    (result) => respond({ ok: true, result }),
    (error: unknown) => respond({ ok: false, error: errorMessage(error).slice(0, 300) }),
  )
})

// The daily copy: checked every minute (from the stored copies), so a failed one is tried
// again a minute later and a restart doesn't make another.
const daily = () => void backups.tick().catch((error: unknown) => log.error('Daily backup failed; trying again in a minute', { error }))
setTimeout(daily, 15_000)
setInterval(daily, 60_000)

serveHealth(service.bus)
log.info('Ready')
