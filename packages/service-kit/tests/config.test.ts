import { afterEach, expect, test } from 'bun:test'
import { ConfigError } from '@social-apis/runtime'
import { serviceKitConfig } from '../src/config'

const saved = { ...process.env }
const restore = (names: string[]) => {
  for (const name of names) {
    if (saved[name] === undefined) delete process.env[name]
    else process.env[name] = saved[name]
  }
}
afterEach(() => restore(['NATS_URL', 'NATS_NKEY_FILE', 'INSTANCE_ID', 'APP_VERSION', 'PORT']))

test('defaults, and what is set, read when asked', () => {
  for (const name of ['NATS_URL', 'NATS_NKEY_FILE', 'INSTANCE_ID', 'APP_VERSION', 'PORT']) delete process.env[name]
  expect(serviceKitConfig()).toEqual({ natsUrl: undefined, natsSeedFile: undefined, instanceId: undefined, version: 'dev', port: 3000 })
  process.env.APP_VERSION = '1.2.3'
  process.env.INSTANCE_ID = 'x-1'
  expect(serviceKitConfig()).toMatchObject({ version: '1.2.3', instanceId: 'x-1' })
})

test('a wrong port stops it', () => {
  process.env.PORT = '0'
  expect(() => serviceKitConfig()).toThrow(ConfigError)
})
