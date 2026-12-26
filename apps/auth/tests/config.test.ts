import { afterEach, expect, test } from 'bun:test'
import { ConfigError } from '@social-apis/runtime'
import { authConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['PUBLIC_URL', 'TOTP_KEY_FILE']))

test('defaults: the key in its secret, links to localhost', () => {
  delete process.env.PUBLIC_URL
  delete process.env.TOTP_KEY_FILE
  expect(authConfig()).toMatchObject({ totpKeyFile: '/run/secrets/totp_key', publicUrl: 'http://localhost:3010' })
})

test('the public address without its trailing slash, and only http(s)', () => {
  process.env.PUBLIC_URL = 'https://app.example.org/'
  expect(authConfig().publicUrl).toBe('https://app.example.org')
  process.env.PUBLIC_URL = 'app.example.org'
  expect(() => authConfig()).toThrow(ConfigError)
})
