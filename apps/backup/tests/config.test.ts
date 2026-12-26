import { afterEach, expect, test } from 'bun:test'
import { ConfigError } from '@social-apis/runtime'
import { backupConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['PGHOST', 'PGPORT', 'BACKUP_RECIPIENT_FILE']))

test('the database to dump, with libpq defaults', () => {
  delete process.env.PGHOST
  delete process.env.PGPORT
  expect(backupConfig().database).toMatchObject({ host: 'db', port: '5432', user: 'social_apis', name: 'social_apis' })
  expect(backupConfig().recipientFile).toBe(process.env.BACKUP_RECIPIENT_FILE ?? '/run/secrets/backup_recipient')
})

test('a wrong port stops it', () => {
  process.env.PGPORT = 'x'
  expect(() => backupConfig()).toThrow(ConfigError)
})
