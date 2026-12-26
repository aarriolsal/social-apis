import { afterEach, expect, test } from 'bun:test'
import { usersConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['LEGACY_DATABASE_URL']))

test('the old database, by default the main one', () => {
  delete process.env.LEGACY_DATABASE_URL
  expect(usersConfig()).toMatchObject({
    legacyDatabaseUrl: 'postgres://social_apis@db:5432/social_apis',
    legacyDatabasePasswordFile: '/run/secrets/main_db_password',
  })
})
