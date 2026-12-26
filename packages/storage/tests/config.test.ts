import { afterEach, expect, test } from 'bun:test'
import { ConfigError } from '@social-apis/runtime'
import { storageConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['S3_ENDPOINT', 'S3_CREDENTIALS_FILE', 'S3_REGION']))

test('none by default, region garage', () => {
  for (const name of ['S3_ENDPOINT', 'S3_CREDENTIALS_FILE', 'S3_REGION']) delete process.env[name]
  expect(storageConfig()).toEqual({ endpoint: undefined, credentialsFile: undefined, region: 'garage' })
})

test('the endpoint must be an http(s) URL', () => {
  process.env.S3_ENDPOINT = 'http://garage:3900/'
  expect(storageConfig().endpoint).toBe('http://garage:3900')
  process.env.S3_ENDPOINT = 'garage:3900'
  expect(() => storageConfig()).toThrow(ConfigError)
})
