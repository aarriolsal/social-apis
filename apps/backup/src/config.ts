// The backup service's configuration, from its environment. Read when asked (the tests change
// it), checked like every configuration (`readConfig`). The database password is a file.
import { tmpdir } from 'node:os'
import { readConfig } from '@social-apis/runtime'

export const backupConfig = () =>
  readConfig((env) => ({
    // The age public key the copies are encrypted with (never the private one here).
    recipientFile: env.string('BACKUP_RECIPIENT_FILE', '/run/secrets/backup_recipient'),
    tmpDir: env.string('TMPDIR', tmpdir()),
    // The database to dump, with libpq's own variables.
    database: {
      path: env.string('PATH', '/usr/local/bin:/usr/bin:/bin'),
      host: env.string('PGHOST', 'db'),
      port: String(env.port('PGPORT', 5432)),
      user: env.string('PGUSER', 'social_apis'),
      name: env.string('PGDATABASE', 'social_apis'),
      passwordFile: env.string('DATABASE_PASSWORD_FILE', undefined),
    },
  }))
