// Once: the old unencrypted copies (the former db-backup's, in a local volume) encrypted and
// moved to storage. Each one is only deleted locally after its upload was checked whole; one
// already in storage is left as it is. Run in the backup service's container with the old
// volume mounted (see the README, «Copias»):
//
//   bun run apps/backup/src/migrate.ts /legacy

import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { storageFromEnv } from '@social-apis/storage'
import { BACKUPS_BUCKET } from '@social-apis/storage/access'
import { backupConfig } from './config'
import { encryptFile, readRecipient } from './dump'
import { legacyName } from './names'
import { logToStderr } from '@social-apis/runtime'

logToStderr()
const dir = process.argv[2]
if (!dir) throw new Error('Where are the old copies? bun run apps/backup/src/migrate.ts <dir>')
const storage = storageFromEnv(BACKUPS_BUCKET)
if (!storage) throw new Error('No storage (S3_ENDPOINT, S3_CREDENTIALS_FILE)')
const recipient = readRecipient(backupConfig().recipientFile)

let moved = 0
let skipped = 0
for (const file of readdirSync(dir).sort()) {
  const name = legacyName(file)
  if (!name) continue
  if (await storage.exists(name)) {
    console.log(`  = ${file}: already in storage as ${name}; left here`)
    skipped++
    continue
  }
  const partial = join(backupConfig().tmpDir, `.partial-${name}`)
  try {
    await encryptFile(recipient, join(dir, file), partial)
    const { bytes } = await storage.uploadVerified(name, partial)
    rmSync(join(dir, file))
    console.log(`  + ${file} → ${name} (${bytes} bytes, checked; local one deleted)`)
    moved++
  } finally {
    rmSync(partial, { force: true })
  }
}
// What the old service left (requests and answers) is no longer used.
for (const file of readdirSync(dir)) if (/^\.(request|done|failed)-/.test(file) || file === '.partial.dump') rmSync(join(dir, file))
console.log(`Moved ${moved}, already there ${skipped}, left in ${dir}: ${readdirSync(dir).join(', ') || 'nothing'}`)
