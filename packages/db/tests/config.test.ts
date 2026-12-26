import { afterEach, expect, test } from 'bun:test'
import { databaseConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['DATABASE_URL', 'DATABASE_PASSWORD_FILE']))

test('where the database is and the file with its password, read when asked', () => {
  delete process.env.DATABASE_URL
  delete process.env.DATABASE_PASSWORD_FILE
  expect(databaseConfig()).toEqual({ url: undefined, passwordFile: undefined })
  process.env.DATABASE_URL = 'postgres://app@db:5432/app'
  process.env.DATABASE_PASSWORD_FILE = '/run/secrets/db'
  expect(databaseConfig()).toEqual({ url: 'postgres://app@db:5432/app', passwordFile: '/run/secrets/db' })
})
